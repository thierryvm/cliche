import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';

import { Glyph, ICON } from '../design/Glyph';
import { UI_STRINGS } from '../strings';
import { pinTrayItem, readTrayPngBytes, saveEditedItem } from './api';
import type { TrayItem } from './api';
import {
  ANNOTATION_COLORS,
  STROKE_WEIGHTS,
  commitHistory,
  createHistory,
  hitTestAnnotation,
  nextStepNumber,
  normaliseBox,
  redoHistory,
  renderAnnotations,
  translateAnnotation,
  undoHistory,
} from './annotations';
import type { Annotation, CropBox, EditorHistory, Point2D, ToolKind } from './annotations';
import {
  computeAnchoredScroll,
  nextStepZoom,
  nextWheelZoom,
  type ZoomAnchor,
} from './zoom';

import './studio.css';

interface AnnotationEditorProps {
  readonly item: TrayItem;
  readonly onSaved: (updated: TrayItem, message: string) => void;
  readonly onClose: () => void;
}

const TOOLS: readonly {
  readonly kind: ToolKind;
  readonly label: string;
  readonly keyHint: string;
  readonly icon: keyof typeof ICON;
}[] = [
  { kind: 'select', label: 'Déplacer', keyHint: 'V', icon: 'select' },
  { kind: 'arrow', label: 'Flèche', keyHint: 'A', icon: 'arrow' },
  { kind: 'rect', label: 'Cadre', keyHint: 'R', icon: 'rect' },
  { kind: 'ellipse', label: 'Cercle', keyHint: 'O', icon: 'ellipse' },
  { kind: 'pen', label: 'Stylet', keyHint: 'P', icon: 'pen' },
  { kind: 'highlighter', label: 'Surligner', keyHint: 'H', icon: 'highlighter' },
  { kind: 'text', label: 'Texte', keyHint: 'T', icon: 'text' },
  { kind: 'step', label: 'Étape 1·2·3', keyHint: 'N', icon: 'step' },
  { kind: 'blur', label: 'Flou', keyHint: 'B', icon: 'mask' },
  { kind: 'crop', label: 'Recadrer', keyHint: 'C', icon: 'crop' },
];

let nextAnnotationUid = 1;
const uid = () => `ann-${Date.now()}-${nextAnnotationUid++}`;

export default function AnnotationEditor({ item, onSaved, onClose }: AnnotationEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [tool, setTool] = useState<ToolKind>('arrow');
  const [color, setColor] = useState<string>(ANNOTATION_COLORS[0].value);
  const [strokeWidth, setStrokeWidth] = useState<number>(STROKE_WEIGHTS[1].width);
  // `null` = fit inside stage; numeric = explicit zoom multiplier (0.25 .. 6.0)
  const [zoom, setZoom] = useState<number | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const pendingZoomAnchorRef = useRef<ZoomAnchor | null>(null);
  const pendingZoomRef = useRef<number | null>(null);
  const panRef = useRef<{
    readonly pointerId: number;
    readonly startX: number;
    readonly startY: number;
    readonly startScrollLeft: number;
    readonly startScrollTop: number;
  } | null>(null);

  const [history, setHistory] = useState<EditorHistory>(() => createHistory());
  const [draft, setDraft] = useState<Annotation | null>(null);
  const [selectedId, setSelectedId] = useState<string | undefined>(undefined);
  const [cropBox, setCropBox] = useState<CropBox | null>(null);

  const [pendingText, setPendingText] = useState<{
    readonly imgPoint: Point2D;
    readonly stageX: number;
    readonly stageY: number;
    readonly value: string;
  } | null>(null);

  // Pointer drag tracking ref (avoids re-renders on every pointer move except visual draft).
  const dragRef = useRef<
    | { readonly mode: 'draw'; readonly start: Point2D }
    | { readonly mode: 'crop'; readonly start: Point2D }
    | {
        readonly mode: 'move';
        readonly id: string;
        readonly last: Point2D;
        readonly moved: boolean;
      }
    | null
  >(null);

  // Load raw PNG bytes via binary IPC -> createImageBitmap (zero canvas tainting!).
  useEffect(() => {
    let cancelled = false;
    let activeBitmap: ImageBitmap | null = null;
    setLoadError(null);

    readTrayPngBytes(item.id)
      .then((bytes) => {
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        return createImageBitmap(new Blob([copy], { type: 'image/png' }));
      })
      .then((bmp) => {
        if (cancelled) {
          bmp.close();
          return;
        }
        activeBitmap = bmp;
        setBitmap(bmp);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoadError(error instanceof Error ? error.message : String(error));
        }
      });

    return () => {
      cancelled = true;
      activeBitmap?.close();
    };
  }, [item.id, item.revision]);

  // Repaint canvas whenever image, annotations, draft, selection, or crop changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !bitmap) return;

    if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
    }

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const all = draft ? [...history.present, draft] : history.present;
    renderAnnotations(
      ctx,
      bitmap,
      bitmap.width,
      bitmap.height,
      all,
      selectedId,
      cropBox ?? undefined,
    );
  }, [bitmap, history.present, draft, selectedId, cropBox]);

  // Returns the real rendered zoom factor even when in "Fit" (`zoom === null`) mode.
  const getCurrentEffectiveZoom = useCallback((): number => {
    if (pendingZoomRef.current !== null) return pendingZoomRef.current;
    if (zoom !== null) return zoom;
    const canvas = canvasRef.current;
    if (canvas && bitmap && bitmap.width > 0) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0) return rect.width / bitmap.width;
    }
    return 1;
  }, [zoom, bitmap]);

  // Anchors a zoom transition to a specific screen point (mouse cursor or stage center).
  const zoomAroundClientPoint = useCallback(
    (nextZoomValue: number, clientX: number, clientY: number) => {
      if (pendingText) return;
      const currentEffective = getCurrentEffectiveZoom();
      if (Math.abs(nextZoomValue - currentEffective) < 0.0005) {
        pendingZoomAnchorRef.current = null;
        return;
      }
      const stage = stageRef.current;
      const canvas = canvasRef.current;
      if (stage && canvas && bitmap && bitmap.width > 0 && bitmap.height > 0) {
        const stageRect = stage.getBoundingClientRect();
        const canvasRect = canvas.getBoundingClientRect();
        if (canvasRect.width > 0 && canvasRect.height > 0) {
          // Use unclamped image-space coordinates so zooming over stage margins
          // scales around the cursor without pulling the image edge to the cursor.
          const imgX = ((clientX - canvasRect.left) / canvasRect.width) * bitmap.width;
          const imgY = ((clientY - canvasRect.top) / canvasRect.height) * bitmap.height;
          pendingZoomAnchorRef.current = {
            imgX,
            imgY,
            pointerInStageX: clientX - stageRect.left,
            pointerInStageY: clientY - stageRect.top,
          };
        }
      }
      pendingZoomRef.current = nextZoomValue;
      setZoom(nextZoomValue);
    },
    [bitmap, getCurrentEffectiveZoom, pendingText],
  );

  const zoomByStepCentered = useCallback(
    (direction: 1 | -1) => {
      const current = getCurrentEffectiveZoom();
      const next = nextStepZoom(current, direction);
      const stage = stageRef.current;
      if (stage) {
        const rect = stage.getBoundingClientRect();
        zoomAroundClientPoint(next, rect.left + rect.width / 2, rect.top + rect.height / 2);
      } else {
        pendingZoomRef.current = next;
        setZoom(next);
      }
    },
    [getCurrentEffectiveZoom, zoomAroundClientPoint],
  );

  // Apply cursor-centered scroll synchronously before paint so the pixel under the cursor never jumps.
  useLayoutEffect(() => {
    pendingZoomRef.current = zoom;
    const anchor = pendingZoomAnchorRef.current;
    pendingZoomAnchorRef.current = null;
    if (!anchor || zoom === null) return;

    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas || !bitmap) return;

    const stageRect = stage.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const canvasOffsetLeftInScroll = canvasRect.left - stageRect.left + stage.scrollLeft;
    const canvasOffsetTopInScroll = canvasRect.top - stageRect.top + stage.scrollTop;

    const { scrollLeft, scrollTop } = computeAnchoredScroll({
      anchor,
      bitmapWidth: bitmap.width,
      bitmapHeight: bitmap.height,
      canvasOffsetLeftInScroll,
      canvasOffsetTopInScroll,
      newCanvasWidth: canvasRect.width,
      newCanvasHeight: canvasRect.height,
    });

    stage.scrollLeft = scrollLeft;
    stage.scrollTop = scrollTop;
  }, [zoom, bitmap]);

  // Native non-passive Ctrl+Wheel listener so WebView2 never triggers page zoom and zoom centers on cursor.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onNativeWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      if (event.deltaY === 0) return;
      event.preventDefault();
      const current = getCurrentEffectiveZoom();
      const next = nextWheelZoom(current, event.deltaY);
      zoomAroundClientPoint(next, event.clientX, event.clientY);
    };
    stage.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onNativeWheel);
  }, [getCurrentEffectiveZoom, zoomAroundClientPoint]);

  const toImagePoint = (clientX: number, clientY: number): Point2D | null => {
    const canvas = canvasRef.current;
    if (!canvas || !bitmap) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0, Math.min(bitmap.width, ((clientX - rect.left) / rect.width) * bitmap.width)),
      y: Math.max(0, Math.min(bitmap.height, ((clientY - rect.top) / rect.height) * bitmap.height)),
    };
  };

  const commitTextPopover = () => {
    if (!pendingText) return;
    const trimmed = pendingText.value.trim();
    if (trimmed !== '') {
      const fontSize = Math.max(18, Math.round(strokeWidth * 4.2));
      const ann: Annotation = {
        id: uid(),
        kind: 'text',
        color,
        width: strokeWidth,
        x: pendingText.imgPoint.x,
        y: pendingText.imgPoint.y,
        text: trimmed,
        fontSize,
      };
      setHistory((prev) => commitHistory(prev, [...prev.present, ann]));
      setSelectedId(ann.id);
    }
    setPendingText(null);
  };

  const handleStagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    // Middle-click OR Space + Left-click pans the zoomed stage smoothly (Figma/Photoshop style).
    const wantsPan = event.button === 1 || (spacePressed && event.button === 0);
    if (!wantsPan) return;
    const stage = stageRef.current;
    if (!stage) return;
    event.preventDefault();
    event.stopPropagation();
    stage.setPointerCapture(event.pointerId);
    panRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startScrollLeft: stage.scrollLeft,
      startScrollTop: stage.scrollTop,
    };
    setIsPanning(true);
  };

  const handleStagePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (!pan) return;
    const stage = stageRef.current;
    if (!stage) return;
    stage.scrollLeft = pan.startScrollLeft - (event.clientX - pan.startX);
    stage.scrollTop = pan.startScrollTop - (event.clientY - pan.startY);
  };

  const handleStagePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current;
    if (!pan || pan.pointerId !== event.pointerId) return;
    panRef.current = null;
    setIsPanning(false);
    try {
      stageRef.current?.releasePointerCapture(event.pointerId);
    } catch {
      // ignore if already released
    }
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (spacePressed || event.button === 1) return;
    if (event.button !== 0 || !bitmap) return;
    if (pendingText) {
      commitTextPopover();
      return;
    }

    const pt = toImagePoint(event.clientX, event.clientY);
    if (!pt) return;

    event.currentTarget.setPointerCapture(event.pointerId);

    if (tool === 'select') {
      const hit = hitTestAnnotation(history.present, pt);
      setSelectedId(hit);
      if (hit) {
        dragRef.current = { mode: 'move', id: hit, last: pt, moved: false };
      }
      return;
    }

    if (tool === 'step') {
      const ann: Annotation = {
        id: uid(),
        kind: 'step',
        color,
        width: strokeWidth,
        x: pt.x,
        y: pt.y,
        number: nextStepNumber(history.present),
        radius: Math.max(16, strokeWidth * 3.4),
      };
      setHistory((prev) => commitHistory(prev, [...prev.present, ann]));
      setSelectedId(ann.id);
      return;
    }

    if (tool === 'text') {
      const stageRect = stageRef.current?.getBoundingClientRect();
      const stageX = stageRect ? Math.max(12, Math.min(stageRect.width - 260, event.clientX - stageRect.left)) : 24;
      const stageY = stageRect ? Math.max(12, Math.min(stageRect.height - 64, event.clientY - stageRect.top)) : 24;
      setPendingText({ imgPoint: pt, stageX, stageY, value: '' });
      return;
    }

    if (tool === 'crop') {
      dragRef.current = { mode: 'crop', start: pt };
      setCropBox({ x: pt.x, y: pt.y, w: 0, h: 0 });
      return;
    }

    setSelectedId(undefined);
    dragRef.current = { mode: 'draw', start: pt };

    const id = uid();
    switch (tool) {
      case 'arrow':
        setDraft({ id, kind: 'arrow', color, width: strokeWidth, x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y });
        break;
      case 'rect':
        setDraft({ id, kind: 'rect', color, width: strokeWidth, x: pt.x, y: pt.y, w: 0, h: 0 });
        break;
      case 'ellipse':
        setDraft({ id, kind: 'ellipse', color, width: strokeWidth, x: pt.x, y: pt.y, w: 0, h: 0 });
        break;
      case 'blur':
        setDraft({
          id,
          kind: 'blur',
          color,
          width: strokeWidth,
          x: pt.x,
          y: pt.y,
          w: 0,
          h: 0,
          blockSize: Math.max(12, strokeWidth * 3),
        });
        break;
      case 'pen':
      case 'highlighter':
        setDraft({ id, kind: tool, color, width: strokeWidth, points: [pt] });
        break;
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const pt = toImagePoint(event.clientX, event.clientY);
    if (!pt) return;

    if (drag.mode === 'crop') {
      setCropBox(normaliseBox(drag.start.x, drag.start.y, pt.x, pt.y));
      return;
    }

    if (drag.mode === 'move') {
      const dx = pt.x - drag.last.x;
      const dy = pt.y - drag.last.y;
      if (dx === 0 && dy === 0) return;
      dragRef.current = { ...drag, last: pt, moved: true };
      setHistory((prev) => ({
        ...prev,
        present: prev.present.map((itemAnn) =>
          itemAnn.id === drag.id ? translateAnnotation(itemAnn, dx, dy) : itemAnn,
        ),
      }));
      return;
    }

    setDraft((prev) => {
      if (!prev) return null;
      switch (prev.kind) {
        case 'arrow':
          return { ...prev, x1: pt.x, y1: pt.y };
        case 'rect':
        case 'ellipse':
        case 'blur': {
          const box = normaliseBox(drag.start.x, drag.start.y, pt.x, pt.y);
          return { ...prev, x: box.x, y: box.y, w: box.w, h: box.h };
        }
        case 'pen':
        case 'highlighter': {
          const last = prev.points[prev.points.length - 1];
          if (last && Math.hypot(pt.x - last.x, pt.y - last.y) < 2) return prev;
          return { ...prev, points: [...prev.points, pt] };
        }
        default:
          return prev;
      }
    });
  };

  const handlePointerUp = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag) return;

    if (drag.mode === 'crop') {
      if (cropBox && (cropBox.w < 16 || cropBox.h < 16)) {
        setCropBox(null);
      }
      return;
    }

    if (drag.mode === 'move') {
      return;
    }

    if (draft) {
      const keep =
        draft.kind === 'pen' || draft.kind === 'highlighter'
          ? draft.points.length >= 2
          : draft.kind === 'arrow'
            ? Math.hypot(draft.x1 - draft.x0, draft.y1 - draft.y0) >= 6
            : draft.kind === 'rect' || draft.kind === 'ellipse' || draft.kind === 'blur'
              ? draft.w >= 6 && draft.h >= 6
              : true;

      if (keep) {
        const finished = draft;
        setHistory((prev) => commitHistory(prev, [...prev.present, finished]));
        setSelectedId(finished.id);
      }
      setDraft(null);
    }
  };

  const exportFlattenedPng = useCallback(async (): Promise<Uint8Array> => {
    if (!bitmap) {
      throw new Error('Image non chargée');
    }

    // Flatten full image + destructive blurs + all vectors into a clean offscreen canvas.
    const full = document.createElement('canvas');
    full.width = bitmap.width;
    full.height = bitmap.height;
    const fullCtx = full.getContext('2d', { willReadFrequently: true });
    if (!fullCtx) throw new Error('Contexte 2D indisponible');

    renderAnnotations(fullCtx, bitmap, bitmap.width, bitmap.height, history.present);

    let target: HTMLCanvasElement = full;
    if (cropBox && cropBox.w >= 16 && cropBox.h >= 16) {
      const cx = Math.max(0, Math.round(cropBox.x));
      const cy = Math.max(0, Math.round(cropBox.y));
      const cw = Math.max(16, Math.min(bitmap.width - cx, Math.round(cropBox.w)));
      const ch = Math.max(16, Math.min(bitmap.height - cy, Math.round(cropBox.h)));

      const cropped = document.createElement('canvas');
      cropped.width = cw;
      cropped.height = ch;
      const cropCtx = cropped.getContext('2d');
      if (!cropCtx) throw new Error('Contexte recadrage indisponible');
      cropCtx.drawImage(full, cx, cy, cw, ch, 0, 0, cw, ch);
      target = cropped;
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      target.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error('Encodage PNG impossible'));
      }, 'image/png');
    });

    return new Uint8Array(await blob.arrayBuffer());
  }, [bitmap, history.present, cropBox]);

  const handleSave = useCallback(
    async (asCopy: boolean, alsoCopy: boolean) => {
      if (saving) return;
      setSaving(true);
      try {
        const pngBytes = await exportFlattenedPng();
        const updated = await saveEditedItem(item.id, pngBytes, asCopy, alsoCopy);
        const msg = asCopy
          ? `Copie annotée ajoutée (${updated.width}×${updated.height})`
          : `Image annotée enregistrée et copiée (${updated.width}×${updated.height})`;
        onSaved(updated, msg);
      } catch (error: unknown) {
        setLoadError(error instanceof Error ? error.message : String(error));
      } finally {
        setSaving(false);
      }
    },
    [saving, exportFlattenedPng, item.id, onSaved],
  );

  // Keyboard shortcuts inside editor
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (pendingText) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (event.ctrlKey || event.metaKey) {
        const lower = event.key.toLowerCase();
        if (lower === 'z' && !event.shiftKey) {
          event.preventDefault();
          setHistory((prev) => undoHistory(prev));
          return;
        }
        if (lower === 'y' || (lower === 'z' && event.shiftKey)) {
          event.preventDefault();
          setHistory((prev) => redoHistory(prev));
          return;
        }
        if (lower === 's' || event.key === 'Enter') {
          event.preventDefault();
          void handleSave(false, true);
          return;
        }
        if (event.key === '+' || event.key === '=') {
          event.preventDefault();
          zoomByStepCentered(1);
          return;
        }
        if (event.key === '-') {
          event.preventDefault();
          zoomByStepCentered(-1);
          return;
        }
        if (event.key === '0') {
          event.preventDefault();
          setZoom(null);
          return;
        }
        return;
      }

      if (event.code === 'Space') {
        const target = event.target instanceof HTMLElement ? event.target : null;
        if (target?.closest('button, a, input, textarea, select, [role="button"]')) {
          return;
        }
        event.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (event.key === '+' || event.key === '=') {
        zoomByStepCentered(1);
        return;
      }
      if (event.key === '-') {
        zoomByStepCentered(-1);
        return;
      }
      if (event.key === '0') {
        setZoom(null);
        return;
      }

      if (event.key === 'Escape') {
        if (cropBox) {
          setCropBox(null);
        } else if (selectedId) {
          setSelectedId(undefined);
        } else {
          onClose();
        }
        return;
      }

      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
        event.preventDefault();
        setHistory((prev) =>
          commitHistory(
            prev,
            prev.present.filter((ann) => ann.id !== selectedId),
          ),
        );
        setSelectedId(undefined);
        return;
      }

      const upper = event.key.toUpperCase();
      const matched = TOOLS.find((t) => t.keyHint === upper);
      if (matched) {
        setTool(matched.kind);
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        setSpacePressed(false);
      }
    };
    const onBlur = () => {
      setSpacePressed(false);
      panRef.current = null;
      setIsPanning(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [pendingText, cropBox, selectedId, onClose, handleSave, zoomByStepCentered]);

  return (
    <section className="s-editor" aria-label="Éditeur d'annotations">
      <div className="s-editor__top">
        <div className="s-editor__top-group">
          <button type="button" className="s-btn-compact" onClick={onClose}>
            <Glyph d={ICON.back} />
            <span>Retour au bac</span>
          </button>
          <span className="s-badge">{item.label}</span>
          <span className="s-card__dims">
            {item.width}×{item.height}
          </span>
        </div>

        <div className="s-editor__top-group">
          <button
            type="button"
            className="s-btn-compact s-btn-compact--icon"
            title="Annuler (Ctrl+Z)"
            aria-label="Annuler"
            disabled={history.past.length === 0}
            onClick={() => setHistory((prev) => undoHistory(prev))}
          >
            <Glyph d={ICON.undo} />
          </button>
          <button
            type="button"
            className="s-btn-compact s-btn-compact--icon"
            title="Rétablir (Ctrl+Y)"
            aria-label="Rétablir"
            disabled={history.future.length === 0}
            onClick={() => setHistory((prev) => redoHistory(prev))}
          >
            <Glyph d={ICON.redo} />
          </button>
          <button
            type="button"
            className="s-btn-compact s-btn-compact--danger"
            disabled={history.present.length === 0 && cropBox === null}
            onClick={() => {
              setHistory((prev) => commitHistory(prev, []));
              setCropBox(null);
              setSelectedId(undefined);
            }}
          >
            Effacer tout
          </button>
          <button
            type="button"
            className="s-btn-compact"
            title="Épingler cette image au-dessus du bureau"
            onClick={() => {
              void pinTrayItem(item.id).catch((err: unknown) => {
                setLoadError(err instanceof Error ? err.message : String(err));
              });
            }}
          >
            <Glyph d={ICON.pin} />
            <span>Épingler</span>
          </button>
          <button
            type="button"
            className="s-btn-compact"
            disabled={saving || !bitmap}
            onClick={() => {
              void handleSave(true, true);
            }}
          >
            Dupliquer
          </button>
          <button
            type="button"
            className="s-btn-compact s-btn-compact--primary"
            disabled={saving || !bitmap}
            onClick={() => {
              void handleSave(false, true);
            }}
          >
            <Glyph d={ICON.check} />
            <span>{saving ? 'Enregistrement…' : 'Enregistrer & Copier'}</span>
          </button>
        </div>
      </div>

      <div className="s-editor__dock" role="toolbar" aria-label="Outils d'annotation">
        {TOOLS.map((t) => (
          <button
            key={t.kind}
            type="button"
            className="s-tool-btn"
            aria-pressed={tool === t.kind}
            title={`${t.label} (${t.keyHint})`}
            onClick={() => setTool(t.kind)}
          >
            <Glyph d={ICON[t.icon]} />
            <span>{t.label}</span>
          </button>
        ))}

        <span className="s-editor__divider" aria-hidden="true" />

        {ANNOTATION_COLORS.map((swatch) => (
          <button
            key={swatch.id}
            type="button"
            className="s-swatch"
            style={{ backgroundColor: swatch.value }}
            aria-label={`Couleur ${swatch.label}`}
            title={swatch.label}
            aria-pressed={color === swatch.value}
            onClick={() => setColor(swatch.value)}
          />
        ))}

        <span className="s-editor__divider" aria-hidden="true" />

        {STROKE_WEIGHTS.map((weight) => (
          <button
            key={weight.id}
            type="button"
            className="s-tool-btn"
            aria-pressed={strokeWidth === weight.width}
            title={`Épaisseur ${weight.label}`}
            onClick={() => setStrokeWidth(weight.width)}
          >
            {weight.label}
          </button>
        ))}

        <span className="s-editor__divider" aria-hidden="true" />

        <div className="s-zoom-controls" role="group" aria-label="Zoom de l'image">
          <button
            type="button"
            className="s-tool-btn"
            title="Dézoomer (- ou Ctrl+Molette sur le point visé)"
            aria-label="Dézoomer"
            onClick={() => zoomByStepCentered(-1)}
          >
            <ZoomOut size={15} strokeWidth={2} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="s-tool-btn s-zoom-readout"
            title="Basculer entre 100 % et ajusté à la fenêtre (0) · Espace+Glisser pour déplacer"
            onClick={() => setZoom((prev) => (prev === null ? 1 : null))}
          >
            {zoom === null ? 'Ajuster' : `${Math.round(zoom * 100)} %`}
          </button>
          <button
            type="button"
            className="s-tool-btn"
            title="Zoomer (+ ou Ctrl+Molette sur le point visé)"
            aria-label="Zoomer"
            onClick={() => zoomByStepCentered(1)}
          >
            <ZoomIn size={15} strokeWidth={2} aria-hidden="true" />
          </button>
          {zoom !== null && (
            <button
              type="button"
              className="s-tool-btn"
              title="Ajuster à la fenêtre (0)"
              aria-label="Ajuster à la fenêtre"
              onClick={() => setZoom(null)}
            >
              <Maximize2 size={14} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {loadError !== null && (
        <div className="c-note c-note--danger" role="alert">
          <Glyph d={ICON.alert} />
          <span>
            <strong>{UI_STRINGS.failure}</strong> — {loadError}
          </span>
        </div>
      )}

      <div
        className={
          zoom !== null ? 's-editor__stage s-editor__stage--zoomed' : 's-editor__stage'
        }
        ref={stageRef}
        style={
          isPanning
            ? { cursor: 'grabbing' }
            : spacePressed
              ? { cursor: 'grab' }
              : undefined
        }
        onPointerDown={handleStagePointerDown}
        onPointerMove={handleStagePointerMove}
        onPointerUp={handleStagePointerUp}
        onPointerCancel={handleStagePointerUp}
      >
        {!bitmap && loadError === null && (
          <p className="c-hint">Chargement de la capture haute définition…</p>
        )}

        <canvas
          ref={canvasRef}
          className="s-editor__canvas"
          style={{
            cursor: isPanning
              ? 'grabbing'
              : spacePressed
                ? 'grab'
                : tool === 'select'
                  ? 'default'
                  : tool === 'text'
                    ? 'text'
                    : 'crosshair',
            ...(zoom !== null && bitmap
              ? {
                  width: `${Math.round(bitmap.width * zoom)}px`,
                  height: `${Math.round(bitmap.height * zoom)}px`,
                  maxWidth: 'none',
                  maxHeight: 'none',
                }
              : {}),
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        />

        {pendingText && (
          <div
            className="s-editor__text-pop"
            style={{ left: pendingText.stageX, top: pendingText.stageY }}
          >
            <input
              type="text"
              className="s-editor__text-input"
              placeholder="Saisissez une note…"
              autoFocus
              value={pendingText.value}
              onChange={(event) =>
                setPendingText((prev) =>
                  prev ? { ...prev, value: event.target.value } : null,
                )
              }
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  commitTextPopover();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  setPendingText(null);
                }
              }}
            />
            <button
              type="button"
              className="s-btn-compact s-btn-compact--primary"
              onClick={commitTextPopover}
            >
              OK
            </button>
          </div>
        )}

        {cropBox && cropBox.w >= 16 && cropBox.h >= 16 && (
          <div className="s-editor__crop-bar">
            <span className="s-card__dims">
              Recadrage : {Math.round(cropBox.w)}×{Math.round(cropBox.h)}
            </span>
            <button
              type="button"
              className="s-btn-compact s-btn-compact--primary"
              onClick={() => {
                void handleSave(false, true);
              }}
            >
              Appliquer & Enregistrer
            </button>
            <button
              type="button"
              className="s-btn-compact"
              onClick={() => setCropBox(null)}
            >
              Annuler
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
