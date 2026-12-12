export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 6;
export const WHEEL_ZOOM_FACTOR = 1.18;

export interface ZoomAnchor {
  /** Image-space coordinate X (0..bitmapWidth) pinned under the pointer. */
  readonly imgX: number;
  /** Image-space coordinate Y (0..bitmapHeight) pinned under the pointer. */
  readonly imgY: number;
  /** Pointer X relative to the scroll container viewport left edge. */
  readonly pointerInStageX: number;
  /** Pointer Y relative to the scroll container viewport top edge. */
  readonly pointerInStageY: number;
}

export function clampZoom(value: number): number {
  const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, value));
  return Math.round(clamped * 1000) / 1000;
}

export function nextWheelZoom(currentZoom: number, deltaY: number): number {
  const factor = deltaY < 0 ? WHEEL_ZOOM_FACTOR : 1 / WHEEL_ZOOM_FACTOR;
  return clampZoom(currentZoom * factor);
}

export function nextStepZoom(currentZoom: number, direction: 1 | -1): number {
  return clampZoom(currentZoom + direction * 0.25);
}

/**
 * Computes the scrollLeft / scrollTop needed after a canvas resize so the
 * anchored image pixel stays directly beneath the user's pointer.
 */
export function computeAnchoredScroll(params: {
  readonly anchor: ZoomAnchor;
  readonly bitmapWidth: number;
  readonly bitmapHeight: number;
  readonly canvasOffsetLeftInScroll: number;
  readonly canvasOffsetTopInScroll: number;
  readonly newCanvasWidth: number;
  readonly newCanvasHeight: number;
}): { readonly scrollLeft: number; readonly scrollTop: number } {
  const {
    anchor,
    bitmapWidth,
    bitmapHeight,
    canvasOffsetLeftInScroll,
    canvasOffsetTopInScroll,
    newCanvasWidth,
    newCanvasHeight,
  } = params;

  if (bitmapWidth <= 0 || bitmapHeight <= 0) {
    return { scrollLeft: 0, scrollTop: 0 };
  }

  const targetXInScroll = canvasOffsetLeftInScroll + (anchor.imgX / bitmapWidth) * newCanvasWidth;
  const targetYInScroll = canvasOffsetTopInScroll + (anchor.imgY / bitmapHeight) * newCanvasHeight;

  return {
    scrollLeft: Math.max(0, Math.round(targetXInScroll - anchor.pointerInStageX)),
    scrollTop: Math.max(0, Math.round(targetYInScroll - anchor.pointerInStageY)),
  };
}
