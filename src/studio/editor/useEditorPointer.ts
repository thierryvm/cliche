import { useRef } from 'react';
import type { Dispatch, MutableRefObject, RefObject, SetStateAction } from 'react';

import {
  commitHistory,
  constrainBoxPoint,
  constrainLinePoint,
  cursorForHandle,
  hitTestAnnotation,
  hitTestHandle,
  nextStepNumber,
  normaliseBox,
  patchAnnotation,
  resizeAnnotationByHandle,
  rgbToHex,
  translateAnnotation,
} from '../annotations';
import type {
  Annotation,
  BeautifyOptions,
  BlurMode,
  CropBox,
  EditorHistory,
  MagnifierZoom,
  Point2D,
  ShapeFillMode,
  TextStyleMode,
  ToolKind,
} from '../annotations';
import { createInitialDraft, isDraftWorthKeeping, uid } from './constants';
import type {
  EditorDragState,
  EditorPanState,
  PendingTextState,
  PickedColorState,
} from './types';

interface UseEditorPointerParams {
  readonly bitmap: ImageBitmap | null;
  readonly effectiveDims: { readonly width: number; readonly height: number } | null;
  readonly activePadding: number;
  readonly beautify: BeautifyOptions;
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly workCanvasRef: RefObject<HTMLCanvasElement | null>;
  readonly stageRef: RefObject<HTMLDivElement | null>;
  readonly panRef: MutableRefObject<EditorPanState | null>;
  readonly tool: ToolKind;
  readonly color: string;
  readonly strokeWidth: number;
  readonly blurMode: BlurMode;
  readonly fillMode: ShapeFillMode;
  readonly textStyle: TextStyleMode;
  readonly magnifierZoom: MagnifierZoom;
  readonly spacePressed: boolean;
  readonly history: EditorHistory;
  readonly draft: Annotation | null;
  readonly selectedId: string | undefined;
  readonly selectedAnnotation: Annotation | undefined;
  readonly eraseHoverId: string | undefined;
  readonly cropBox: CropBox | null;
  readonly pendingText: PendingTextState | null;
  readonly setHistory: Dispatch<SetStateAction<EditorHistory>>;
  readonly setDraft: Dispatch<SetStateAction<Annotation | null>>;
  readonly setSelectedId: Dispatch<SetStateAction<string | undefined>>;
  readonly setEraseHoverId: Dispatch<SetStateAction<string | undefined>>;
  readonly setCropBox: Dispatch<SetStateAction<CropBox | null>>;
  readonly setPendingText: Dispatch<SetStateAction<PendingTextState | null>>;
  readonly setPickedColor: Dispatch<SetStateAction<PickedColorState | null>>;
  readonly setHoverCursor: Dispatch<SetStateAction<string | null>>;
  readonly setIsPanning: Dispatch<SetStateAction<boolean>>;
}

export function useEditorPointer({
  bitmap,
  effectiveDims,
  activePadding,
  beautify,
  canvasRef,
  workCanvasRef,
  stageRef,
  panRef,
  tool,
  color,
  strokeWidth,
  blurMode,
  fillMode,
  textStyle,
  magnifierZoom,
  spacePressed,
  history,
  draft,
  selectedId,
  selectedAnnotation,
  eraseHoverId,
  cropBox,
  pendingText,
  setHistory,
  setDraft,
  setSelectedId,
  setEraseHoverId,
  setCropBox,
  setPendingText,
  setPickedColor,
  setHoverCursor,
  setIsPanning,
}: UseEditorPointerParams) {
  const dragRef = useRef<EditorDragState | null>(null);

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

      const canDirectMove = tool !== 'pen' && tool !== 'highlighter' && tool !== 'crop';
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

    const initial = createInitialDraft({
      id: uid(),
      tool,
      pt,
      color,
      strokeWidth,
      fillMode,
      blurMode,
      magnifierZoom,
    });
    if (initial) {
      setDraft(initial);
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
      if (selectedAnnotation) {
        const handle = hitTestHandle(selectedAnnotation, pt, 14);
        if (handle) {
          setHoverCursor(cursorForHandle(handle));
          return;
        }
        const canDirectMove = tool !== 'pen' && tool !== 'highlighter' && tool !== 'crop';
        if (
          canDirectMove &&
          hitTestAnnotation([selectedAnnotation], pt, 4) === selectedAnnotation.id
        ) {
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
      if (isDraftWorthKeeping(draft)) {
        const finished = draft;
        setHistory((prev) => commitHistory(prev, [...prev.present, finished]));
        setSelectedId(finished.id);
      }
      setDraft(null);
    }
  };

  return {
    commitTextPopover,
    handleStagePointerDown,
    handleStagePointerMove,
    handleStagePointerUp,
    handleCanvasDoubleClick,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
  };
}
