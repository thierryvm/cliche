import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Circle,
  Copy,
  Crop,
  Eraser,
  Highlighter,
  Maximize2,
  Minus,
  MousePointer2,
  Pen,
  Pencil,
  Pin,
  Pipette,
  Redo2,
  Ruler,
  ScanText,
  Search,
  ShieldAlert,
  ShieldOff,
  Sparkles,
  Square,
  SunMedium,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import { Glyph, ICON } from '../design/Glyph';
import { UI_STRINGS } from '../strings';
import {
  detectTraySecrets,
  getStudioPrefs,
  ocrTrayItem,
  pinTrayItem,
  readTrayPngBytes,
  renameTrayItem,
  saveEditedItem,
} from './api';
import type { TrayItem } from './api';
import {
  ANNOTATION_COLORS,
  BEAUTIFY_BACKGROUNDS,
  DEFAULT_BEAUTIFY,
  STROKE_WEIGHTS,
  commitHistory,
  computeBeautifiedDimensions,
  constrainBoxPoint,
  constrainLinePoint,
  createHistory,
  cursorForHandle,
  hitTestAnnotation,
  hitTestHandle,
  nextStepNumber,
  normaliseBox,
  patchAnnotation,
  redoHistory,
  renderAnnotations,
  renderBeautifiedFrame,
  resizeAnnotationByHandle,
  rgbToHex,
  translateAnnotation,
  undoHistory,
} from './annotations';
import type {
  Annotation,
  BeautifyOptions,
  BlurMode,
  CropBox,
  EditorHistory,
  HandleKind,
  MagnifierZoom,
  Point2D,
  ShapeFillMode,
  StylePatch,
  TextStyleMode,
  ToolKind,
} from './annotations';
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

/** Circled "1" badge icon matching the numbered step markers drawn on canvas. */
function StepBadgeIcon({
  size = 15,
  strokeWidth = 2,
}: {
  readonly size?: number | string | undefined;
  readonly strokeWidth?: number | string | undefined;
  readonly 'aria-hidden'?: boolean | 'true' | 'false' | undefined;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M10.5 9.5L12 8v8M10 16h4" />
    </svg>
  );
}

type ToolIconComp = LucideIcon | typeof StepBadgeIcon;

const TOOLS: readonly {
  readonly kind: ToolKind;
  readonly label: string;
  readonly keyHint: string;
  readonly Icon: ToolIconComp;
}[] = [
  { kind: 'select', label: 'Déplacer', keyHint: 'V', Icon: MousePointer2 },
  { kind: 'arrow', label: 'Flèche', keyHint: 'A', Icon: ArrowUpRight },
  { kind: 'line', label: 'Ligne', keyHint: 'L', Icon: Minus },
  { kind: 'rect', label: 'Cadre', keyHint: 'R', Icon: Square },
  { kind: 'ellipse', label: 'Cercle', keyHint: 'O', Icon: Circle },
  { kind: 'pen', label: 'Stylet', keyHint: 'P', Icon: Pen },
  { kind: 'highlighter', label: 'Surligner', keyHint: 'H', Icon: Highlighter },
  { kind: 'text', label: 'Texte', keyHint: 'T', Icon: Type },
  { kind: 'step', label: 'Étape', keyHint: 'N', Icon: StepBadgeIcon },
  { kind: 'blur', label: 'Flouter', keyHint: 'B', Icon: ShieldOff },
  { kind: 'spotlight', label: 'Projecteur', keyHint: 'S', Icon: SunMedium },
  { kind: 'magnifier', label: 'Loupe', keyHint: 'M', Icon: Search },
  { kind: 'eyedropper', label: 'Pipette', keyHint: 'I', Icon: Pipette },
  { kind: 'ruler', label: 'Règle', keyHint: 'D', Icon: Ruler },
  { kind: 'eraser', label: 'Gomme', keyHint: 'E', Icon: Eraser },
  { kind: 'crop', label: 'Recadrer', keyHint: 'C', Icon: Crop },
];

const BLUR_MODES: readonly { readonly id: BlurMode; readonly label: string }[] = [
  { id: 'mosaic', label: 'Mosaïque' },
  { id: 'soft', label: 'Flou doux' },
  { id: 'solid', label: 'Noir plein' },
];

const FILL_MODES: readonly { readonly id: ShapeFillMode; readonly label: string }[] = [
  { id: 'outline', label: 'Contour' },
  { id: 'tinted', label: 'Teinté' },
];

const TEXT_STYLES: readonly { readonly id: TextStyleMode; readonly label: string }[] = [
  { id: 'pill', label: 'Pilule' },
  { id: 'plain', label: 'Sans fond' },
];

const BEAUTIFY_PADDINGS: readonly { readonly value: 32 | 56 | 84; readonly label: string }[] = [
  { value: 32, label: 'S' },
  { value: 56, label: 'M' },
  { value: 84, label: 'L' },
];

const BEAUTIFY_RADII: readonly { readonly value: 0 | 12 | 20; readonly label: string }[] = [
  { value: 0, label: '0' },
  { value: 12, label: '12' },
  { value: 20, label: '20' },
];

let nextAnnotationUid = 1;
const uid = () => `ann-${Date.now()}-${nextAnnotationUid++}`;

export default function AnnotationEditor({ item, onSaved, onClose }: AnnotationEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const workCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [tool, setTool] = useState<ToolKind>('arrow');
  const [color, setColor] = useState<string>(ANNOTATION_COLORS[0].value);
  const [strokeWidth, setStrokeWidth] = useState<number>(STROKE_WEIGHTS[1].width);
  const [blurMode, setBlurMode] = useState<BlurMode>('mosaic');
  const [fillMode, setFillMode] = useState<ShapeFillMode>('outline');
  const [textStyle, setTextStyle] = useState<TextStyleMode>('pill');
  const [magnifierZoom, setMagnifierZoom] = useState<MagnifierZoom>(2);

  const [beautify, setBeautify] = useState<BeautifyOptions>(DEFAULT_BEAUTIFY);
  const [beautifyBarOpen, setBeautifyBarOpen] = useState(false);

  const [itemLabel, setItemLabel] = useState<string>(item.label);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState<string>(item.label);

  const [pickedColor, setPickedColor] = useState<{
    readonly hex: string;
    readonly rgb: string;
    readonly copied: boolean;
  } | null>(null);

  useEffect(() => {
    setItemLabel(item.label);
    setTitleDraft(item.label);
  }, [item.id, item.label]);

  // `null` = fit inside stage; numeric = explicit zoom multiplier (0.25 .. 6.0)
  const [zoom, setZoom] = useState<number | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [hoverCursor, setHoverCursor] = useState<string | null>(null);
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
  const [eraseHoverId, setEraseHoverId] = useState<string | undefined>(undefined);
  const [cropBox, setCropBox] = useState<CropBox | null>(null);
  const [ocrBusy, setOcrBusy] = useState<'ocr' | 'secrets' | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [editorShortcuts, setEditorShortcuts] = useState<Readonly<Record<string, string>>>({});

  useEffect(() => {
    let alive = true;
    getStudioPrefs().then(
      (p) => {
        if (alive && p.editorShortcuts) setEditorShortcuts(p.editorShortcuts);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  const resolvedTools = useMemo(
    () =>
      TOOLS.map((t) => ({
        ...t,
        keyHint: editorShortcuts[t.kind] ?? t.keyHint,
      })),
    [editorShortcuts],
  );

  const [pendingText, setPendingText] = useState<{
    readonly editingId?: string;
    readonly imgPoint: Point2D;
    readonly stageX: number;
    readonly stageY: number;
    readonly value: string;
  } | null>(null);

  const dragRef = useRef<
    | { readonly mode: 'draw'; readonly start: Point2D }
    | { readonly mode: 'crop'; readonly start: Point2D }
    | {
        readonly mode: 'move';
        readonly id: string;
        readonly last: Point2D;
        readonly snapshot: readonly Annotation[];
        readonly moved: boolean;
      }
    | {
        readonly mode: 'resize';
        readonly id: string;
        readonly handle: HandleKind;
        readonly snapshot: readonly Annotation[];
        readonly moved: boolean;
      }
    | {
        readonly mode: 'erase';
        readonly snapshot: readonly Annotation[];
        readonly erasedAny: boolean;
      }
    | null
  >(null);

  const selectedAnnotation = useMemo(
    () => (selectedId ? history.present.find((a) => a.id === selectedId) : undefined),
    [history.present, selectedId],
  );

  const activePadding = beautify.enabled ? beautify.padding : 0;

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

  // Repaint canvas whenever image, annotations, draft, selection, crop, or Beautify changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !bitmap) return;

    const outDims = computeBeautifiedDimensions(bitmap.width, bitmap.height, beautify);
    if (canvas.width !== outDims.width || canvas.height !== outDims.height) {
      canvas.width = outDims.width;
      canvas.height = outDims.height;
    }

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const all = draft ? [...history.present, draft] : history.present;

    if (!beautify.enabled) {
      renderAnnotations(
        ctx,
        bitmap,
        bitmap.width,
        bitmap.height,
        all,
        selectedId,
        cropBox ?? undefined,
        tool === 'eraser' ? eraseHoverId : undefined,
      );
      return;
    }

    if (!workCanvasRef.current) {
      workCanvasRef.current = document.createElement('canvas');
    }
    const work = workCanvasRef.current;
    if (work.width !== bitmap.width || work.height !== bitmap.height) {
      work.width = bitmap.width;
      work.height = bitmap.height;
    }
    const workCtx = work.getContext('2d', { willReadFrequently: true });
    if (!workCtx) return;

    renderAnnotations(
      workCtx,
      bitmap,
      bitmap.width,
      bitmap.height,
      all,
      selectedId,
      cropBox ?? undefined,
      tool === 'eraser' ? eraseHoverId : undefined,
    );
    renderBeautifiedFrame(ctx, work, bitmap.width, bitmap.height, beautify);
  }, [bitmap, history.present, draft, selectedId, cropBox, beautify, tool, eraseHoverId]);

  const effectiveDims = useMemo(() => {
    if (!bitmap) return null;
    return computeBeautifiedDimensions(bitmap.width, bitmap.height, beautify);
  }, [bitmap, beautify]);

  // Returns the real rendered zoom factor even when in "Fit" (`zoom === null`) mode.
  const getCurrentEffectiveZoom = useCallback((): number => {
    if (pendingZoomRef.current !== null) return pendingZoomRef.current;
    if (zoom !== null) return zoom;
    const canvas = canvasRef.current;
    if (canvas && effectiveDims && effectiveDims.width > 0) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0) return rect.width / effectiveDims.width;
    }
    return 1;
  }, [zoom, effectiveDims]);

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
      if (stage && canvas && effectiveDims && effectiveDims.width > 0 && effectiveDims.height > 0) {
        const stageRect = stage.getBoundingClientRect();
        const canvasRect = canvas.getBoundingClientRect();
        if (canvasRect.width > 0 && canvasRect.height > 0) {
          const imgX = ((clientX - canvasRect.left) / canvasRect.width) * effectiveDims.width;
          const imgY = ((clientY - canvasRect.top) / canvasRect.height) * effectiveDims.height;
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
    [effectiveDims, getCurrentEffectiveZoom, pendingText],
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

  useLayoutEffect(() => {
    pendingZoomRef.current = zoom;
    const anchor = pendingZoomAnchorRef.current;
    pendingZoomAnchorRef.current = null;
    if (!anchor || zoom === null) return;

    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas || !effectiveDims) return;

    const stageRect = stage.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    const canvasOffsetLeftInScroll = canvasRect.left - stageRect.left + stage.scrollLeft;
    const canvasOffsetTopInScroll = canvasRect.top - stageRect.top + stage.scrollTop;

    const { scrollLeft, scrollTop } = computeAnchoredScroll({
      anchor,
      bitmapWidth: effectiveDims.width,
      bitmapHeight: effectiveDims.height,
      canvasOffsetLeftInScroll,
      canvasOffsetTopInScroll,
      newCanvasWidth: canvasRect.width,
      newCanvasHeight: canvasRect.height,
    });

    stage.scrollLeft = scrollLeft;
    stage.scrollTop = scrollTop;
  }, [zoom, effectiveDims]);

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
    if (!canvas || !bitmap || !effectiveDims) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const canvasX = ((clientX - rect.left) / rect.width) * effectiveDims.width;
    const canvasY = ((clientY - rect.top) / rect.height) * effectiveDims.height;
    return {
      x: Math.max(0, Math.min(bitmap.width, canvasX - activePadding)),
      y: Math.max(0, Math.min(bitmap.height, canvasY - activePadding)),
    };
  };

  /** Applies a live style patch to the currently selected annotation (with Undo/Redo). */
  const applyStyleToSelected = useCallback(
    (patch: StylePatch) => {
      if (!selectedId) return;
      setHistory((prev) => {
        const idx = prev.present.findIndex((a) => a.id === selectedId);
        if (idx === -1) return prev;
        const next = prev.present.map((a) => (a.id === selectedId ? patchAnnotation(a, patch) : a));
        return commitHistory(prev, next);
      });
    },
    [selectedId],
  );

  const handleSelectColor = (nextColor: string) => {
    setColor(nextColor);
    applyStyleToSelected({ color: nextColor });
  };

  const handleSelectWidth = (nextWidth: number) => {
    setStrokeWidth(nextWidth);
    applyStyleToSelected({ width: nextWidth });
  };

  const handleSelectBlurMode = (nextMode: BlurMode) => {
    setBlurMode(nextMode);
    applyStyleToSelected({ blurMode: nextMode });
  };

  const handleSelectFillMode = (nextMode: ShapeFillMode) => {
    setFillMode(nextMode);
    applyStyleToSelected({ fillMode: nextMode });
  };

  const handleSelectTextStyle = (nextStyle: TextStyleMode) => {
    setTextStyle(nextStyle);
    applyStyleToSelected({ textStyle: nextStyle });
  };

  const handleSelectMagnifierZoom = (nextZoom: MagnifierZoom) => {
    setMagnifierZoom(nextZoom);
    applyStyleToSelected({ zoomFactor: nextZoom });
  };

  const commitTextPopover = () => {
    if (!pendingText) return;
    const trimmed = pendingText.value.trim();
    if (pendingText.editingId) {
      if (trimmed === '') {
        setHistory((prev) =>
          commitHistory(
            prev,
            prev.present.filter((a) => a.id !== pendingText.editingId),
          ),
        );
        setSelectedId(undefined);
      } else {
        setHistory((prev) =>
          commitHistory(
            prev,
            prev.present.map((a) =>
              a.id === pendingText.editingId ? patchAnnotation(a, { text: trimmed }) : a,
            ),
          ),
        );
      }
    } else if (trimmed !== '') {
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
        styleMode: textStyle,
      };
      setHistory((prev) => commitHistory(prev, [...prev.present, ann]));
      setSelectedId(ann.id);
    }
    setPendingText(null);
  };

  const handleStagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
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

  const handleCanvasDoubleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const pt = toImagePoint(event.clientX, event.clientY);
    if (!pt) return;
    const hitId = hitTestAnnotation(history.present, pt);
    if (!hitId) return;
    const found = history.present.find((a) => a.id === hitId);
    if (found?.kind !== 'text') return;

    const stageRect = stageRef.current?.getBoundingClientRect();
    const stageX = stageRect
      ? Math.max(12, Math.min(stageRect.width - 260, event.clientX - stageRect.left))
      : 24;
    const stageY = stageRect
      ? Math.max(12, Math.min(stageRect.height - 64, event.clientY - stageRect.top))
      : 24;
    setSelectedId(found.id);
    setPendingText({
      editingId: found.id,
      imgPoint: { x: found.x, y: found.y },
      stageX,
      stageY,
      value: found.text,
    });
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

    // Eyedropper (Pipette) samples the exact underlying pixel color and copies #HEX.
    if (tool === 'eyedropper') {
      const sampleCanvas = beautify.enabled ? workCanvasRef.current : canvasRef.current;
      const sampleCtx = sampleCanvas?.getContext('2d', { willReadFrequently: true });
      if (sampleCtx && sampleCanvas) {
        const px = Math.max(0, Math.min(sampleCanvas.width - 1, Math.round(pt.x)));
        const py = Math.max(0, Math.min(sampleCanvas.height - 1, Math.round(pt.y)));
        const data = sampleCtx.getImageData(px, py, 1, 1).data;
        const r = data[0] ?? 0;
        const g = data[1] ?? 0;
        const b = data[2] ?? 0;
        const hex = rgbToHex(r, g, b);
        const rgb = `rgb(${r}, ${g}, ${b})`;
        let copied = false;
        if (navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText(hex).catch(() => {});
          copied = true;
        }
        setPickedColor({ hex, rgb, copied });
      }
      return;
    }

    // Eraser (Gomme) clicks or sweeps to remove specific annotations cleanly.
    if (tool === 'eraser') {
      event.currentTarget.setPointerCapture(event.pointerId);
      const hit = hitTestAnnotation(history.present, pt, 16);
      const snapshot = history.present;
      if (hit) {
        setHistory((prev) => ({
          ...prev,
          present: prev.present.filter((a) => a.id !== hit),
        }));
        if (selectedId === hit) setSelectedId(undefined);
        setEraseHoverId(undefined);
        dragRef.current = { mode: 'erase', snapshot, erasedAny: true };
      } else {
        dragRef.current = { mode: 'erase', snapshot, erasedAny: false };
      }
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);

    // Allow grabbing a resize handle on the currently selected annotation from ANY tool!
    if (selectedAnnotation) {
      const handle = hitTestHandle(selectedAnnotation, pt, 14);
      if (handle) {
        dragRef.current = {
          mode: 'resize',
          id: selectedAnnotation.id,
          handle,
          snapshot: history.present,
          moved: false,
        };
        return;
      }

      // Allow directly dragging the ALREADY-SELECTED object (e.g. Magnifier, Spotlight,
      // Rect, Arrow, Step, Text) without forcing the user to switch to the Select tool!
      const canDirectMove =
        tool !== 'pen' && tool !== 'highlighter' && tool !== 'crop';
      if (canDirectMove && hitTestAnnotation([selectedAnnotation], pt, 4) === selectedAnnotation.id) {
        dragRef.current = {
          mode: 'move',
          id: selectedAnnotation.id,
          last: pt,
          snapshot: history.present,
          moved: false,
        };
        return;
      }
    }

    if (tool === 'select') {
      const hit = hitTestAnnotation(history.present, pt);
      setSelectedId(hit);
      if (hit) {
        dragRef.current = {
          mode: 'move',
          id: hit,
          last: pt,
          snapshot: history.present,
          moved: false,
        };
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
      const stageX = stageRect
        ? Math.max(12, Math.min(stageRect.width - 260, event.clientX - stageRect.left))
        : 24;
      const stageY = stageRect
        ? Math.max(12, Math.min(stageRect.height - 64, event.clientY - stageRect.top))
        : 24;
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
        setDraft({
          id,
          kind: 'arrow',
          color,
          width: strokeWidth,
          x0: pt.x,
          y0: pt.y,
          x1: pt.x,
          y1: pt.y,
        });
        break;
      case 'line':
        setDraft({
          id,
          kind: 'line',
          color,
          width: strokeWidth,
          x0: pt.x,
          y0: pt.y,
          x1: pt.x,
          y1: pt.y,
        });
        break;
      case 'ruler':
        setDraft({
          id,
          kind: 'ruler',
          color: color === '#0f172a' ? '#0ea5e9' : color,
          width: strokeWidth,
          x0: pt.x,
          y0: pt.y,
          x1: pt.x,
          y1: pt.y,
        });
        break;
      case 'rect':
        setDraft({
          id,
          kind: 'rect',
          color,
          width: strokeWidth,
          x: pt.x,
          y: pt.y,
          w: 0,
          h: 0,
          fillMode,
        });
        break;
      case 'ellipse':
        setDraft({
          id,
          kind: 'ellipse',
          color,
          width: strokeWidth,
          x: pt.x,
          y: pt.y,
          w: 0,
          h: 0,
          fillMode,
        });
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
          mode: blurMode,
        });
        break;
      case 'spotlight':
        setDraft({
          id,
          kind: 'spotlight',
          color,
          width: strokeWidth,
          x: pt.x,
          y: pt.y,
          w: 0,
          h: 0,
        });
        break;
      case 'magnifier':
        setDraft({
          id,
          kind: 'magnifier',
          color,
          width: strokeWidth,
          x: pt.x,
          y: pt.y,
          w: 0,
          h: 0,
          zoomFactor: magnifierZoom,
        });
        break;
      case 'pen':
      case 'highlighter':
        setDraft({ id, kind: tool, color, width: strokeWidth, points: [pt] });
        break;
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toImagePoint(event.clientX, event.clientY);
    if (!pt) return;

    const drag = dragRef.current;
    if (!drag) {
      if (tool === 'eyedropper') {
        setHoverCursor('crosshair');
        return;
      }
      if (tool === 'eraser') {
        const hit = hitTestAnnotation(history.present, pt, 16);
        setEraseHoverId(hit);
        setHoverCursor(hit ? 'pointer' : 'crosshair');
        return;
      }
      if (eraseHoverId !== undefined) {
        setEraseHoverId(undefined);
      }
      // Update cursor when hovering handles or body of the selected annotation.
      if (selectedAnnotation) {
        const handle = hitTestHandle(selectedAnnotation, pt, 14);
        if (handle) {
          setHoverCursor(cursorForHandle(handle));
          return;
        }
        const canDirectMove =
          tool !== 'pen' && tool !== 'highlighter' && tool !== 'crop';
        if (canDirectMove && hitTestAnnotation([selectedAnnotation], pt, 4) === selectedAnnotation.id) {
          setHoverCursor('move');
          return;
        }
      }
      if (tool === 'select') {
        const hit = hitTestAnnotation(history.present, pt);
        setHoverCursor(hit ? 'grab' : null);
      } else {
        setHoverCursor(null);
      }
      return;
    }

    if (drag.mode === 'crop') {
      const targetPt = event.shiftKey ? constrainBoxPoint(drag.start, pt) : pt;
      setCropBox(normaliseBox(drag.start.x, drag.start.y, targetPt.x, targetPt.y));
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

    if (drag.mode === 'erase') {
      const hit = hitTestAnnotation(history.present, pt, 16);
      if (hit) {
        dragRef.current = { ...drag, erasedAny: true };
        setHistory((prev) => ({
          ...prev,
          present: prev.present.filter((a) => a.id !== hit),
        }));
        if (selectedId === hit) setSelectedId(undefined);
        setEraseHoverId(undefined);
      }
      return;
    }

    if (drag.mode === 'resize') {
      dragRef.current = { ...drag, moved: true };
      setHistory((prev) => ({
        ...prev,
        present: prev.present.map((itemAnn) =>
          itemAnn.id === drag.id
            ? resizeAnnotationByHandle(itemAnn, drag.handle, pt, event.shiftKey)
            : itemAnn,
        ),
      }));
      return;
    }

    setDraft((prev) => {
      if (!prev) return null;
      switch (prev.kind) {
        case 'arrow':
        case 'line':
        case 'ruler': {
          const endPt = event.shiftKey ? constrainLinePoint(drag.start, pt) : pt;
          return { ...prev, x1: endPt.x, y1: endPt.y };
        }
        case 'rect':
        case 'ellipse':
        case 'blur':
        case 'spotlight': {
          const endPt = event.shiftKey ? constrainBoxPoint(drag.start, pt) : pt;
          const box = normaliseBox(drag.start.x, drag.start.y, endPt.x, endPt.y);
          return { ...prev, x: box.x, y: box.y, w: box.w, h: box.h };
        }
        case 'magnifier': {
          // Always square so the circular lens matches its bounding box cleanly.
          const endPt = constrainBoxPoint(drag.start, pt);
          const box = normaliseBox(drag.start.x, drag.start.y, endPt.x, endPt.y);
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

    if (drag.mode === 'erase') {
      if (drag.erasedAny) {
        setHistory((prev) => ({
          past: [...prev.past, drag.snapshot].slice(-60),
          present: prev.present,
          future: [],
        }));
      }
      return;
    }

    if (drag.mode === 'move' || drag.mode === 'resize') {
      if (drag.moved) {
        setHistory((prev) => ({
          past: [...prev.past, drag.snapshot].slice(-60),
          present: prev.present,
          future: [],
        }));
      }
      return;
    }

    if (draft) {
      const keep =
        draft.kind === 'pen' || draft.kind === 'highlighter'
          ? draft.points.length >= 2
          : draft.kind === 'arrow' || draft.kind === 'line' || draft.kind === 'ruler'
            ? Math.hypot(draft.x1 - draft.x0, draft.y1 - draft.y0) >= 6
            : draft.kind === 'rect' ||
                draft.kind === 'ellipse' ||
                draft.kind === 'blur' ||
                draft.kind === 'spotlight' ||
                draft.kind === 'magnifier'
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

    if (beautify.enabled) {
      const outDims = computeBeautifiedDimensions(target.width, target.height, beautify);
      const framed = document.createElement('canvas');
      framed.width = outDims.width;
      framed.height = outDims.height;
      const framedCtx = framed.getContext('2d');
      if (!framedCtx) throw new Error('Contexte Vitrine indisponible');
      renderBeautifiedFrame(framedCtx, target, target.width, target.height, beautify);
      target = framed;
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      target.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error('Encodage PNG impossible'));
      }, 'image/png');
    });

    return new Uint8Array(await blob.arrayBuffer());
  }, [bitmap, history.present, cropBox, beautify]);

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
        const el = event.target instanceof HTMLElement ? event.target : null;
        if (el?.closest('button, a, input, textarea, select, [role="button"]')) {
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
      const matched = resolvedTools.find((t) => t.keyHint === upper);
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
  }, [pendingText, cropBox, selectedId, onClose, handleSave, zoomByStepCentered, resolvedTools]);

  // Contextual sub-mode strip reflects either the selected object or the active tool.
  const activeColor = selectedAnnotation ? selectedAnnotation.color : color;
  const activeWidth = selectedAnnotation ? selectedAnnotation.width : strokeWidth;
  const activeBlurMode =
    selectedAnnotation?.kind === 'blur' ? (selectedAnnotation.mode ?? 'mosaic') : blurMode;
  const activeFillMode =
    selectedAnnotation?.kind === 'rect' || selectedAnnotation?.kind === 'ellipse'
      ? (selectedAnnotation.fillMode ?? 'outline')
      : fillMode;
  const activeTextStyle =
    selectedAnnotation?.kind === 'text' ? (selectedAnnotation.styleMode ?? 'pill') : textStyle;
  const activeMagZoom =
    selectedAnnotation?.kind === 'magnifier' ? selectedAnnotation.zoomFactor : magnifierZoom;

  const showBlurModes = tool === 'blur' || selectedAnnotation?.kind === 'blur';
  const showFillModes =
    tool === 'rect' ||
    tool === 'ellipse' ||
    selectedAnnotation?.kind === 'rect' ||
    selectedAnnotation?.kind === 'ellipse';
  const showTextModes = tool === 'text' || selectedAnnotation?.kind === 'text';
  const showMagModes = tool === 'magnifier' || selectedAnnotation?.kind === 'magnifier';

  const resolvedCanvasCursor = isPanning
    ? 'grabbing'
    : spacePressed
      ? 'grab'
      : hoverCursor
        ? hoverCursor
        : tool === 'select'
          ? 'default'
          : tool === 'text'
            ? 'text'
            : 'crosshair';

  const handleAutoMaskSecrets = useCallback(async () => {
    setOcrBusy('secrets');
    setLoadError(null);
    try {
      const scan = await detectTraySecrets(item.id);
      if (scan.boxes.length === 0) {
        setStatusBanner(`Aucun secret détecté (${scan.wordsScanned} mots analysés · ${scan.engine})`);
        return;
      }
      const added: Annotation[] = scan.boxes.map((box) => ({
        id: uid(),
        kind: 'blur',
        color,
        width: strokeWidth,
        x: box.x,
        y: box.y,
        w: Math.max(12, box.w),
        h: Math.max(12, box.h),
        blockSize: Math.max(12, strokeWidth * 3),
        mode: blurMode,
      }));
      setHistory((prev) => commitHistory(prev, [...prev.present, ...added]));
      const kinds = Array.from(new Set(scan.boxes.map((b) => b.kind))).join(', ');
      setStatusBanner(
        `${scan.boxes.length} secret${scan.boxes.length > 1 ? 's' : ''} masqué${scan.boxes.length > 1 ? 's' : ''} (${kinds}) — Ctrl+Z pour annuler`,
      );
    } catch (error: unknown) {
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      setOcrBusy(null);
    }
  }, [blurMode, color, item.id, strokeWidth]);

  const handleExtractOcr = useCallback(async () => {
    setOcrBusy('ocr');
    setLoadError(null);
    try {
      const res = await ocrTrayItem(item.id, true);
      if (res.fullText.trim().length === 0) {
        setStatusBanner(`Aucun texte reconnu dans cette vue (${res.engine})`);
      } else {
        const preview =
          res.fullText.length > 90 ? `${res.fullText.slice(0, 90).replace(/\s+/g, ' ')}…` : res.fullText.replace(/\s+/g, ' ');
        setStatusBanner(
          `OCR ${UI_STRINGS.copied} (${res.words.length} mots · ${res.engine}) : « ${preview} »`,
        );
      }
    } catch (error: unknown) {
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      setOcrBusy(null);
    }
  }, [item.id]);

  const commitTitleRename = useCallback(async () => {
    const trimmed = titleDraft.trim();
    setEditingTitle(false);
    if (trimmed === '' || trimmed === itemLabel) {
      setTitleDraft(itemLabel);
      return;
    }
    try {
      const updated = await renameTrayItem(item.id, trimmed);
      setItemLabel(updated.label);
      setTitleDraft(updated.label);
    } catch (error: unknown) {
      setTitleDraft(itemLabel);
      setLoadError(error instanceof Error ? error.message : String(error));
    }
  }, [item.id, itemLabel, titleDraft]);

  return (
    <section className="s-editor" aria-label="Éditeur d'annotations">
      <div className="s-editor__top">
        <div className="s-editor__top-group">
          <button type="button" className="s-btn-compact" onClick={onClose}>
            <ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />
            <span>Retour au bac</span>
          </button>
          {editingTitle ? (
            <input
              type="text"
              className="s-editor__title-input"
              value={titleDraft}
              autoFocus
              aria-label="Renommer cette capture"
              onChange={(event) => setTitleDraft(event.target.value)}
              onBlur={() => {
                void commitTitleRename();
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void commitTitleRename();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  setEditingTitle(false);
                  setTitleDraft(itemLabel);
                }
              }}
            />
          ) : (
            <button
              type="button"
              className="s-editor__title-btn"
              title={`${itemLabel} — Cliquer pour renommer`}
              onClick={() => {
                setTitleDraft(itemLabel);
                setEditingTitle(true);
              }}
            >
              <span className="s-editor__title-text">{itemLabel}</span>
              <Pencil size={12} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
          <span className="s-card__dims">
            {effectiveDims
              ? `${effectiveDims.width}×${effectiveDims.height}`
              : `${item.width}×${item.height}`}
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
            <Undo2 size={15} strokeWidth={2} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="s-btn-compact s-btn-compact--icon"
            title="Rétablir (Ctrl+Y)"
            aria-label="Rétablir"
            disabled={history.future.length === 0}
            onClick={() => setHistory((prev) => redoHistory(prev))}
          >
            <Redo2 size={15} strokeWidth={2} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="s-btn-compact s-btn-compact--danger"
            title="Supprimer l'élément sélectionné (Suppr)"
            aria-label="Supprimer l'élément sélectionné"
            disabled={selectedId === undefined}
            onClick={() => {
              if (!selectedId) return;
              setHistory((prev) =>
                commitHistory(
                  prev,
                  prev.present.filter((ann) => ann.id !== selectedId),
                ),
              );
              setSelectedId(undefined);
            }}
          >
            <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
            <span>Supprimer</span>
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
            <Pin size={15} strokeWidth={2} aria-hidden="true" />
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
            <Check size={15} strokeWidth={2.2} aria-hidden="true" />
            <span>{saving ? 'Enregistrement…' : 'Enregistrer & Copier'}</span>
          </button>
        </div>
      </div>

      {/* Structured 2-row Studio Dock: Row 1 = Tools, Row 2 = Colors + Stroke + Context + Vitrine + Zoom */}
      <div className="s-editor__dock" role="toolbar" aria-label="Outils d'annotation">
        <div className="s-editor__dock-row s-editor__dock-row--tools">
          {resolvedTools.map((t) => {
            const IconComp = t.Icon;
            return (
              <button
                key={t.kind}
                type="button"
                className="s-tool-btn"
                aria-pressed={tool === t.kind}
                title={
                  t.kind === 'blur'
                    ? `Flouter manuellement une zone (${t.keyHint}) · Mosaïque, Flou doux ou Noir plein`
                    : `${t.label} (${t.keyHint}) · Maintenez Maj pour contraindre`
                }
                onClick={() => setTool(t.kind)}
              >
                <IconComp size={15} strokeWidth={2} aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <div className="s-editor__dock-row s-editor__dock-row--props">
          <div className="s-swatch-group" role="group" aria-label="Palette de couleurs">
            {ANNOTATION_COLORS.map((swatch) => (
              <button
                key={swatch.id}
                type="button"
                className="s-swatch"
                style={{ backgroundColor: swatch.value }}
                aria-label={`Couleur ${swatch.label}`}
                title={swatch.label}
                aria-pressed={activeColor === swatch.value}
                onClick={() => handleSelectColor(swatch.value)}
              />
            ))}
          </div>

          <span className="s-editor__divider" aria-hidden="true" />

          <div className="s-editor__cluster" role="group" aria-label="Épaisseur du trait">
            {STROKE_WEIGHTS.map((weight) => (
              <button
                key={weight.id}
                type="button"
                className="s-tool-btn s-tool-btn--compact"
                aria-pressed={activeWidth === weight.width}
                title={`Épaisseur ${weight.label}`}
                onClick={() => handleSelectWidth(weight.width)}
              >
                {weight.label}
              </button>
            ))}
          </div>

          {showBlurModes && (
            <>
              <span className="s-editor__divider" aria-hidden="true" />
              <div className="s-editor__cluster" role="group" aria-label="Style de masquage">
                {BLUR_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="s-tool-btn s-tool-btn--compact"
                    aria-pressed={activeBlurMode === m.id}
                    onClick={() => handleSelectBlurMode(m.id)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </>
          )}

          {showFillModes && (
            <>
              <span className="s-editor__divider" aria-hidden="true" />
              <div className="s-editor__cluster" role="group" aria-label="Remplissage de forme">
                {FILL_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="s-tool-btn s-tool-btn--compact"
                    aria-pressed={activeFillMode === m.id}
                    onClick={() => handleSelectFillMode(m.id)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </>
          )}

          {showTextModes && (
            <>
              <span className="s-editor__divider" aria-hidden="true" />
              <div className="s-editor__cluster" role="group" aria-label="Style du texte">
                {TEXT_STYLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="s-tool-btn s-tool-btn--compact"
                    aria-pressed={activeTextStyle === s.id}
                    onClick={() => handleSelectTextStyle(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </>
          )}

          {showMagModes && (
            <>
              <span className="s-editor__divider" aria-hidden="true" />
              <div className="s-editor__cluster" role="group" aria-label="Grossissement loupe">
                {([2, 3] as const).map((factor) => (
                  <button
                    key={factor}
                    type="button"
                    className="s-tool-btn s-tool-btn--compact"
                    aria-pressed={activeMagZoom === factor}
                    onClick={() => handleSelectMagnifierZoom(factor)}
                  >
                    ×{factor}
                  </button>
                ))}
              </div>
            </>
          )}

          <span className="s-editor__divider" aria-hidden="true" />

          <button
            type="button"
            className="s-tool-btn s-tool-btn--compact"
            disabled={ocrBusy !== null}
            title="Scanner automatiquement les clés API, tokens, e-mails, IP et IBAN via OCR local (en complément de l'outil manuel Flouter)"
            onClick={() => {
              void handleAutoMaskSecrets();
            }}
          >
            <ShieldAlert size={15} strokeWidth={2} aria-hidden="true" />
            <span>{ocrBusy === 'secrets' ? 'Analyse…' : 'Auto-secrets'}</span>
          </button>

          <button
            type="button"
            className="s-tool-btn s-tool-btn--compact"
            disabled={ocrBusy !== null}
            title="Extrait 100 % localement tout le texte visible sur cette image et le copie dans le presse-papiers"
            onClick={() => {
              void handleExtractOcr();
            }}
          >
            <ScanText size={15} strokeWidth={2} aria-hidden="true" />
            <span>{ocrBusy === 'ocr' ? 'OCR…' : 'OCR Texte'}</span>
          </button>

          <button
            type="button"
            className="s-tool-btn s-tool-btn--compact"
            aria-pressed={beautify.enabled || beautifyBarOpen}
            title="Mode Vitrine : ajoute un fond dégradé, des coins arrondis et une ombre douce"
            onClick={() => {
              if (!beautify.enabled) {
                setBeautify((prev) => ({ ...prev, enabled: true }));
                setBeautifyBarOpen(true);
              } else {
                setBeautifyBarOpen((prev) => !prev);
              }
            }}
          >
            <Sparkles size={15} strokeWidth={2} aria-hidden="true" />
            <span>{beautify.enabled ? 'Vitrine active' : 'Vitrine'}</span>
          </button>

          <span className="s-editor__divider" aria-hidden="true" />

          <div className="s-zoom-controls" role="group" aria-label="Zoom de l'image">
            <button
              type="button"
              className="s-tool-btn s-tool-btn--compact"
              title="Dézoomer (- ou Ctrl+Molette sur le point visé)"
              aria-label="Dézoomer"
              onClick={() => zoomByStepCentered(-1)}
            >
              <ZoomOut size={15} strokeWidth={2} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="s-tool-btn s-tool-btn--compact s-zoom-readout"
              title="Basculer entre 100 % et ajusté à la fenêtre (0) · Espace+Glisser pour déplacer"
              onClick={() => setZoom((prev) => (prev === null ? 1 : null))}
            >
              {zoom === null ? 'Ajuster' : `${Math.round(zoom * 100)} %`}
            </button>
            <button
              type="button"
              className="s-tool-btn s-tool-btn--compact"
              title="Zoomer (+ ou Ctrl+Molette sur le point visé)"
              aria-label="Zoomer"
              onClick={() => zoomByStepCentered(1)}
            >
              <ZoomIn size={15} strokeWidth={2} aria-hidden="true" />
            </button>
            {zoom !== null && (
              <button
                type="button"
                className="s-tool-btn s-tool-btn--compact"
                title="Ajuster à la fenêtre (0)"
                aria-label="Ajuster à la fenêtre"
                onClick={() => setZoom(null)}
              >
                <Maximize2 size={14} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {beautifyBarOpen && (
          <div className="s-editor__beautify-bar" role="region" aria-label="Options Mode Vitrine">
            <button
              type="button"
              className="s-tool-btn s-tool-btn--compact"
              aria-pressed={beautify.enabled}
              onClick={() => setBeautify((prev) => ({ ...prev, enabled: !prev.enabled }))}
            >
              {beautify.enabled ? 'Cadre activé' : 'Cadre désactivé'}
            </button>

            <span className="s-editor__divider" aria-hidden="true" />

            <div className="s-swatch-group s-swatch-group--grads" role="group" aria-label="Fonds dégradés">
              {BEAUTIFY_BACKGROUNDS.map((bg) => (
                <button
                  key={bg.id}
                  type="button"
                  className="s-grad-swatch"
                  style={{ background: bg.css }}
                  title={bg.label}
                  aria-label={`Fond ${bg.label}`}
                  aria-pressed={beautify.backgroundId === bg.id}
                  onClick={() =>
                    setBeautify((prev) => ({ ...prev, enabled: true, backgroundId: bg.id }))
                  }
                />
              ))}
            </div>

            <span className="s-editor__divider" aria-hidden="true" />

            <div className="s-editor__cluster" role="group" aria-label="Marge extérieure">
              <span className="s-editor__mini-label">Marge</span>
              {BEAUTIFY_PADDINGS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  className="s-tool-btn s-tool-btn--compact"
                  aria-pressed={beautify.padding === p.value}
                  onClick={() =>
                    setBeautify((prev) => ({ ...prev, enabled: true, padding: p.value }))
                  }
                >
                  {p.label}
                </button>
              ))}
            </div>

            <span className="s-editor__divider" aria-hidden="true" />

            <div className="s-editor__cluster" role="group" aria-label="Coins arrondis">
              <span className="s-editor__mini-label">Coins</span>
              {BEAUTIFY_RADII.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  className="s-tool-btn s-tool-btn--compact"
                  aria-pressed={beautify.radius === r.value}
                  onClick={() =>
                    setBeautify((prev) => ({ ...prev, enabled: true, radius: r.value }))
                  }
                >
                  {r.label}
                </button>
              ))}
            </div>

            <span className="s-editor__divider" aria-hidden="true" />

            <button
              type="button"
              className="s-tool-btn s-tool-btn--compact"
              aria-pressed={beautify.shadow}
              onClick={() =>
                setBeautify((prev) => ({ ...prev, enabled: true, shadow: !prev.shadow }))
              }
            >
              Ombre
            </button>
          </div>
        )}
      </div>

      {statusBanner !== null && (
        <div className="c-note" role="status" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <span>{statusBanner}</span>
          <button
            type="button"
            className="s-btn-compact s-btn-compact--icon"
            aria-label={UI_STRINGS.dismissMessage}
            onClick={() => setStatusBanner(null)}
          >
            <X size={13} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      )}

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
            cursor: resolvedCanvasCursor,
            ...(zoom !== null && effectiveDims
              ? {
                  width: `${Math.round(effectiveDims.width * zoom)}px`,
                  height: `${Math.round(effectiveDims.height * zoom)}px`,
                  maxWidth: 'none',
                  maxHeight: 'none',
                }
              : {}),
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onDoubleClick={handleCanvasDoubleClick}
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

        {pickedColor && (
          <div className="s-editor__eyedropper-bar" role="status" aria-live="polite">
            <span
              className="s-editor__eyedropper-dot"
              style={{ backgroundColor: pickedColor.hex }}
              aria-hidden="true"
            />
            <span className="s-editor__eyedropper-hex">{pickedColor.hex}</span>
            <span className="s-editor__eyedropper-rgb">{pickedColor.rgb}</span>
            <button
              type="button"
              className="s-btn-compact"
              onClick={() => {
                if (navigator.clipboard?.writeText) {
                  void navigator.clipboard.writeText(pickedColor.hex).catch(() => {});
                }
                setPickedColor((prev) => (prev ? { ...prev, copied: true } : null));
              }}
            >
              <Copy size={13} strokeWidth={2} aria-hidden="true" />
              <span>{pickedColor.copied ? 'Copié !' : 'Copier HEX'}</span>
            </button>
            <button
              type="button"
              className="s-btn-compact s-btn-compact--primary"
              onClick={() => {
                handleSelectColor(pickedColor.hex);
                setTool('arrow');
              }}
            >
              Utiliser
            </button>
            <button
              type="button"
              className="s-btn-compact s-btn-compact--icon"
              aria-label={UI_STRINGS.windowClose}
              onClick={() => setPickedColor(null)}
            >
              <X size={13} strokeWidth={2} aria-hidden="true" />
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
