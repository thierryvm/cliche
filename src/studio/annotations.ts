/**
 * Pure annotation model, undo/redo history, hit-testing, resize handles,
 * Shift geometric constraints, high-DPI Canvas 2D renderer with masks flattened
 * into the pixels (only `solid` hides a secret, see `BlurMode`), Spotlight,
 * Magnifier loupe, and Beautify (Mode Vitrine) framing.
 */

import { t } from '../i18n/translate';

export type ToolKind =
  | 'select'
  | 'arrow'
  | 'line'
  | 'rect'
  | 'ellipse'
  | 'pen'
  | 'highlighter'
  | 'text'
  | 'step'
  | 'blur'
  | 'spotlight'
  | 'magnifier'
  | 'eyedropper'
  | 'ruler'
  | 'eraser'
  | 'crop';

/**
 * How a masked region is drawn. All three overwrite the pixels, so no layer is
 * left to peel off, but only `solid` removes the information: `mosaic` and
 * `soft` are computed from the original pixels, and text under them has been
 * recovered in tests by blurring candidate strings until one matches.
 */
export type BlurMode = 'mosaic' | 'soft' | 'solid';
export type ShapeFillMode = 'outline' | 'tinted';
export type TextStyleMode = 'pill' | 'plain';
export type MagnifierZoom = 2 | 3;

export type HandleKind =
  | 'nw'
  | 'n'
  | 'ne'
  | 'e'
  | 'se'
  | 's'
  | 'sw'
  | 'w'
  | 'start'
  | 'end';

export interface HandlePoint {
  readonly kind: HandleKind;
  readonly x: number;
  readonly y: number;
}

export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface CropBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export type BeautifyBgId =
  | 'polar'
  | 'ocean'
  | 'aurora'
  | 'emerald'
  | 'amethyst'
  | 'slate'
  | 'sunset'
  | 'nordic'
  | 'solar'
  | 'midnight'
  | 'sand'
  | 'carbon';

export interface BeautifyOptions {
  readonly enabled: boolean;
  readonly backgroundId: BeautifyBgId;
  readonly padding: 0 | 32 | 56 | 84;
  readonly radius: 0 | 12 | 20;
  readonly shadow: boolean;
  readonly insetBorder: boolean;
}

export const DEFAULT_BEAUTIFY: BeautifyOptions = {
  enabled: false,
  backgroundId: 'polar',
  padding: 56,
  radius: 12,
  shadow: true,
  insetBorder: true,
};

export const BEAUTIFY_BACKGROUNDS: readonly {
  readonly id: BeautifyBgId;
  readonly label: string;
  readonly stops: readonly [string, string, string];
  readonly css: string;
}[] = [
  {
    id: 'polar',
    label: t('Nuit polaire'),
    stops: ['#0f172a', '#1e3a5f', '#0c4a6e'],
    css: 'linear-gradient(135deg, #0f172a 0%, #1e3a5f 52%, #0c4a6e 100%)',
  },
  {
    id: 'ocean',
    label: t('Océan boréal'),
    stops: ['#0284c7', '#2563eb', '#4f46e5'],
    css: 'linear-gradient(135deg, #0284c7 0%, #2563eb 52%, #4f46e5 100%)',
  },
  {
    id: 'aurora',
    label: t('Aurore corail'),
    stops: ['#f97316', '#ec4899', '#8b5cf6'],
    css: 'linear-gradient(135deg, #f97316 0%, #ec4899 52%, #8b5cf6 100%)',
  },
  {
    id: 'emerald',
    label: t('Émeraude'),
    stops: ['#064e3b', '#059669', '#0d9488'],
    css: 'linear-gradient(135deg, #064e3b 0%, #059669 52%, #0d9488 100%)',
  },
  {
    id: 'amethyst',
    label: t('Améthyste'),
    stops: ['#312e81', '#7c3aed', '#c026d3'],
    css: 'linear-gradient(135deg, #312e81 0%, #7c3aed 52%, #c026d3 100%)',
  },
  {
    id: 'slate',
    label: t('Ardoise claire'),
    stops: ['#e2e8f0', '#cbd5e1', '#94a3b8'],
    css: 'linear-gradient(135deg, #e2e8f0 0%, #cbd5e1 52%, #94a3b8 100%)',
  },
  {
    id: 'sunset',
    label: t('Crépuscule'),
    stops: ['#be123c', '#e11d48', '#fb923c'],
    css: 'linear-gradient(135deg, #be123c 0%, #e11d48 52%, #fb923c 100%)',
  },
  {
    id: 'nordic',
    label: t('Forêt nordique'),
    stops: ['#0f2922', '#115e59', '#14b8a6'],
    css: 'linear-gradient(135deg, #0f2922 0%, #115e59 52%, #14b8a6 100%)',
  },
  {
    id: 'solar',
    label: t('Or solaire'),
    stops: ['#78350f', '#d97706', '#fbbf24'],
    css: 'linear-gradient(135deg, #78350f 0%, #d97706 52%, #fbbf24 100%)',
  },
  {
    id: 'midnight',
    label: t('Minuit indigo'),
    stops: ['#090d1f', '#1e1b4b', '#3730a3'],
    css: 'linear-gradient(135deg, #090d1f 0%, #1e1b4b 52%, #3730a3 100%)',
  },
  {
    id: 'sand',
    label: t('Sable doux'),
    stops: ['#fef3c7', '#fde68a', '#fca5a5'],
    css: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 52%, #fca5a5 100%)',
  },
  {
    id: 'carbon',
    label: t('Carbone mat'),
    stops: ['#18181b', '#27272a', '#3f3f46'],
    css: 'linear-gradient(135deg, #18181b 0%, #27272a 52%, #3f3f46 100%)',
  },
] as const;

/** Formats clamped 8-bit RGB channels into an uppercase `#RRGGBB` string. */
export function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`.toUpperCase();
}

interface BaseAnnotation {
  readonly id: string;
  readonly color: string;
  readonly width: number;
}

export interface ArrowAnnotation extends BaseAnnotation {
  readonly kind: 'arrow';
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface LineAnnotation extends BaseAnnotation {
  readonly kind: 'line';
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface RulerAnnotation extends BaseAnnotation {
  readonly kind: 'ruler';
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface RectAnnotation extends BaseAnnotation {
  readonly kind: 'rect';
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly fillMode?: ShapeFillMode;
}

export interface EllipseAnnotation extends BaseAnnotation {
  readonly kind: 'ellipse';
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly fillMode?: ShapeFillMode;
}

export interface PathAnnotation extends BaseAnnotation {
  readonly kind: 'pen' | 'highlighter';
  readonly points: readonly Point2D[];
}

export interface TextAnnotation extends BaseAnnotation {
  readonly kind: 'text';
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly fontSize: number;
  readonly styleMode?: TextStyleMode;
}

export interface StepAnnotation extends BaseAnnotation {
  readonly kind: 'step';
  readonly x: number;
  readonly y: number;
  readonly number: number;
  readonly radius: number;
}

export interface BlurAnnotation extends BaseAnnotation {
  readonly kind: 'blur';
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly blockSize: number;
  readonly mode?: BlurMode;
}

export interface SpotlightAnnotation extends BaseAnnotation {
  readonly kind: 'spotlight';
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface MagnifierAnnotation extends BaseAnnotation {
  readonly kind: 'magnifier';
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly zoomFactor: MagnifierZoom;
}

export type Annotation =
  | ArrowAnnotation
  | LineAnnotation
  | RulerAnnotation
  | RectAnnotation
  | EllipseAnnotation
  | PathAnnotation
  | TextAnnotation
  | StepAnnotation
  | BlurAnnotation
  | SpotlightAnnotation
  | MagnifierAnnotation;

export interface EditorHistory {
  readonly past: readonly (readonly Annotation[])[];
  readonly present: readonly Annotation[];
  readonly future: readonly (readonly Annotation[])[];
}

export const ANNOTATION_COLORS = [
  { id: 'coral', label: t('Rouge'), value: '#ef4444' },
  { id: 'cyan', label: t('Cyan'), value: '#0ea5e9' },
  { id: 'amber', label: t('Ambre'), value: '#f59e0b' },
  { id: 'emerald', label: t('Vert'), value: '#10b981' },
  { id: 'violet', label: t('Violet'), value: '#8b5cf6' },
  { id: 'white', label: t('Blanc'), value: '#ffffff' },
  { id: 'noir', label: t('Noir'), value: '#0f172a' },
] as const;

export const STROKE_WEIGHTS = [
  { id: 'sm', label: t('Fin'), width: 3 },
  { id: 'md', label: t('Moyen'), width: 5 },
  { id: 'lg', label: t('Épais'), width: 9 },
] as const;

const MAX_HISTORY = 60;
const MIN_BOX_SIZE = 8;

export function createHistory(initial: readonly Annotation[] = []): EditorHistory {
  return { past: [], present: initial, future: [] };
}

export function commitHistory(
  history: EditorHistory,
  next: readonly Annotation[],
): EditorHistory {
  const past = [...history.past, history.present].slice(-MAX_HISTORY);
  return { past, present: next, future: [] };
}

export function undoHistory(history: EditorHistory): EditorHistory {
  const previous = history.past[history.past.length - 1];
  if (!previous) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future].slice(0, MAX_HISTORY),
  };
}

export function redoHistory(history: EditorHistory): EditorHistory {
  const next = history.future[0];
  if (!next) return history;
  return {
    past: [...history.past, history.present].slice(-MAX_HISTORY),
    present: next,
    future: history.future.slice(1),
  };
}

export function nextStepNumber(annotations: readonly Annotation[]): number {
  let max = 0;
  for (const item of annotations) {
    if (item.kind === 'step' && item.number > max) {
      max = item.number;
    }
  }
  return max + 1;
}

export function normaliseBox(x0: number, y0: number, x1: number, y1: number): CropBox {
  return {
    x: Math.min(x0, x1),
    y: Math.min(y0, y1),
    w: Math.abs(x1 - x0),
    h: Math.abs(y1 - y0),
  };
}

/** Snaps an endpoint relative to `start` to the nearest 45-degree angle (Shift constraint). */
export function constrainLinePoint(start: Point2D, current: Point2D): Point2D {
  const dx = current.x - start.x;
  const dy = current.y - start.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return current;
  const step = Math.PI / 4;
  const snapped = Math.round(Math.atan2(dy, dx) / step) * step;
  return {
    x: start.x + Math.cos(snapped) * dist,
    y: start.y + Math.sin(snapped) * dist,
  };
}

/** Locks a dragged box to a 1:1 square/circle starting at `start` (Shift constraint). */
export function constrainBoxPoint(start: Point2D, current: Point2D): Point2D {
  const dx = current.x - start.x;
  const dy = current.y - start.y;
  const side = Math.max(Math.abs(dx), Math.abs(dy));
  return {
    x: start.x + (dx < 0 ? -side : side),
    y: start.y + (dy < 0 ? -side : side),
  };
}

export function translateAnnotation(item: Annotation, dx: number, dy: number): Annotation {
  switch (item.kind) {
    case 'arrow':
    case 'line':
    case 'ruler':
      return {
        ...item,
        x0: item.x0 + dx,
        y0: item.y0 + dy,
        x1: item.x1 + dx,
        y1: item.y1 + dy,
      };
    case 'rect':
    case 'ellipse':
    case 'blur':
    case 'spotlight':
    case 'magnifier':
      return { ...item, x: item.x + dx, y: item.y + dy };
    case 'pen':
    case 'highlighter':
      return {
        ...item,
        points: item.points.map((pt) => ({ x: pt.x + dx, y: pt.y + dy })),
      };
    case 'text':
    case 'step':
      return { ...item, x: item.x + dx, y: item.y + dy };
  }
}

/** Returns interactive resize handles for the currently selected annotation. */
export function getAnnotationHandles(item: Annotation): readonly HandlePoint[] {
  switch (item.kind) {
    case 'arrow':
    case 'line':
    case 'ruler':
      return [
        { kind: 'start', x: item.x0, y: item.y0 },
        { kind: 'end', x: item.x1, y: item.y1 },
      ];
    case 'rect':
    case 'ellipse':
    case 'blur':
    case 'spotlight':
    case 'magnifier': {
      const mx = item.x + item.w / 2;
      const my = item.y + item.h / 2;
      const x2 = item.x + item.w;
      const y2 = item.y + item.h;
      return [
        { kind: 'nw', x: item.x, y: item.y },
        { kind: 'n', x: mx, y: item.y },
        { kind: 'ne', x: x2, y: item.y },
        { kind: 'e', x: x2, y: my },
        { kind: 'se', x: x2, y: y2 },
        { kind: 's', x: mx, y: y2 },
        { kind: 'sw', x: item.x, y: y2 },
        { kind: 'w', x: item.x, y: my },
      ];
    }
    case 'pen':
    case 'highlighter':
    case 'text':
    case 'step':
      return [];
  }
}

/** Hit-tests resize handles on the selected annotation. */
export function hitTestHandle(
  item: Annotation,
  point: Point2D,
  radius = 12,
): HandleKind | undefined {
  for (const handle of getAnnotationHandles(item)) {
    if (Math.hypot(point.x - handle.x, point.y - handle.y) <= radius) {
      return handle.kind;
    }
  }
  return undefined;
}

/** Returns the CSS cursor name for a resize handle. */
export function cursorForHandle(handle: HandleKind): string {
  switch (handle) {
    case 'nw':
    case 'se':
      return 'nwse-resize';
    case 'ne':
    case 'sw':
      return 'nesw-resize';
    case 'n':
    case 's':
      return 'ns-resize';
    case 'e':
    case 'w':
      return 'ew-resize';
    case 'start':
    case 'end':
      return 'move';
  }
}

/** Resizes an annotation by dragging one of its handles. */
export function resizeAnnotationByHandle(
  item: Annotation,
  handle: HandleKind,
  point: Point2D,
  constrain = false,
): Annotation {
  if (item.kind === 'arrow' || item.kind === 'line' || item.kind === 'ruler') {
    if (handle === 'start') {
      const next = constrain
        ? constrainLinePoint({ x: item.x1, y: item.y1 }, point)
        : point;
      return { ...item, x0: next.x, y0: next.y };
    }
    if (handle === 'end') {
      const next = constrain
        ? constrainLinePoint({ x: item.x0, y: item.y0 }, point)
        : point;
      return { ...item, x1: next.x, y1: next.y };
    }
    return item;
  }

  if (
    item.kind === 'rect' ||
    item.kind === 'ellipse' ||
    item.kind === 'blur' ||
    item.kind === 'spotlight' ||
    item.kind === 'magnifier'
  ) {
    let left = item.x;
    let top = item.y;
    let right = item.x + item.w;
    let bottom = item.y + item.h;

    if (handle === 'nw' || handle === 'w' || handle === 'sw') {
      left = Math.min(point.x, right - MIN_BOX_SIZE);
    }
    if (handle === 'ne' || handle === 'e' || handle === 'se') {
      right = Math.max(point.x, left + MIN_BOX_SIZE);
    }
    if (handle === 'nw' || handle === 'n' || handle === 'ne') {
      top = Math.min(point.y, bottom - MIN_BOX_SIZE);
    }
    if (handle === 'sw' || handle === 's' || handle === 'se') {
      bottom = Math.max(point.y, top + MIN_BOX_SIZE);
    }

    let w = right - left;
    let h = bottom - top;

    if (constrain || item.kind === 'magnifier') {
      const side = Math.max(MIN_BOX_SIZE, Math.max(w, h));
      if (handle === 'nw' || handle === 'w' || handle === 'sw') {
        left = right - side;
      }
      if (handle === 'nw' || handle === 'n' || handle === 'ne') {
        top = bottom - side;
      }
      w = side;
      h = side;
    }

    return { ...item, x: left, y: top, w, h };
  }

  return item;
}

export interface StylePatch {
  readonly color?: string;
  readonly width?: number;
  readonly fillMode?: ShapeFillMode;
  readonly blurMode?: BlurMode;
  readonly textStyle?: TextStyleMode;
  readonly zoomFactor?: MagnifierZoom;
  readonly text?: string;
}

/** Applies a style or text patch to an existing annotation (live inspector). */
export function patchAnnotation(item: Annotation, patch: StylePatch): Annotation {
  const nextColor = patch.color ?? item.color;
  const nextWidth = patch.width ?? item.width;

  switch (item.kind) {
    case 'rect':
    case 'ellipse':
      return {
        ...item,
        color: nextColor,
        width: nextWidth,
        fillMode: patch.fillMode ?? item.fillMode ?? 'outline',
      };
    case 'blur':
      return {
        ...item,
        color: nextColor,
        width: nextWidth,
        blockSize: patch.width !== undefined ? Math.max(12, patch.width * 3) : item.blockSize,
        mode: patch.blurMode ?? item.mode ?? 'mosaic',
      };
    case 'text':
      return {
        ...item,
        color: nextColor,
        width: nextWidth,
        fontSize:
          patch.width !== undefined ? Math.max(18, Math.round(patch.width * 4.2)) : item.fontSize,
        styleMode: patch.textStyle ?? item.styleMode ?? 'pill',
        text: patch.text ?? item.text,
      };
    case 'step':
      return {
        ...item,
        color: nextColor,
        width: nextWidth,
        radius: patch.width !== undefined ? Math.max(16, patch.width * 3.4) : item.radius,
      };
    case 'magnifier':
      return {
        ...item,
        color: nextColor,
        width: nextWidth,
        zoomFactor: patch.zoomFactor ?? item.zoomFactor,
      };
    case 'arrow':
    case 'line':
    case 'ruler':
    case 'pen':
    case 'highlighter':
    case 'spotlight':
      return {
        ...item,
        color: nextColor,
        width: nextWidth,
      };
  }
}

function distanceToSegment(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Finds the top-most annotation under a point in image pixel coordinates. */
export function hitTestAnnotation(
  annotations: readonly Annotation[],
  point: Point2D,
  tolerance = 14,
): string | undefined {
  for (let i = annotations.length - 1; i >= 0; i -= 1) {
    const item = annotations[i];
    if (!item) continue;

    switch (item.kind) {
      case 'step': {
        if (Math.hypot(point.x - item.x, point.y - item.y) <= item.radius + tolerance * 0.5) {
          return item.id;
        }
        break;
      }
      case 'text': {
        const approxW = Math.max(60, item.text.length * item.fontSize * 0.62 + 20);
        const approxH = item.fontSize * 1.5 + 10;
        if (
          point.x >= item.x - 10 &&
          point.x <= item.x + approxW &&
          point.y >= item.y - approxH &&
          point.y <= item.y + 12
        ) {
          return item.id;
        }
        break;
      }
      case 'rect':
      case 'ellipse':
      case 'blur':
      case 'spotlight':
      case 'magnifier': {
        if (
          point.x >= item.x - tolerance &&
          point.x <= item.x + item.w + tolerance &&
          point.y >= item.y - tolerance &&
          point.y <= item.y + item.h + tolerance
        ) {
          return item.id;
        }
        break;
      }
      case 'arrow':
      case 'line':
      case 'ruler': {
        if (
          distanceToSegment(
            point,
            { x: item.x0, y: item.y0 },
            { x: item.x1, y: item.y1 },
          ) <=
          item.width + tolerance
        ) {
          return item.id;
        }
        break;
      }
      case 'pen':
      case 'highlighter': {
        for (let j = 0; j < item.points.length - 1; j += 1) {
          const a = item.points[j];
          const b = item.points[j + 1];
          if (a && b && distanceToSegment(point, a, b) <= item.width + tolerance) {
            return item.id;
          }
        }
        break;
      }
    }
  }
  return undefined;
}

/**
 * Block pixelation written directly into the canvas ImageData. The original
 * pixels are gone, but their averages remain: cosmetic, not for secrets.
 */
export function applyDestructiveBlur(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  blockSize: number,
): void {
  const rx = Math.max(0, Math.floor(x));
  const ry = Math.max(0, Math.floor(y));
  const rw = Math.min(ctx.canvas.width - rx, Math.ceil(w));
  const rh = Math.min(ctx.canvas.height - ry, Math.ceil(h));
  if (rw <= 0 || rh <= 0) return;

  const block = Math.max(10, Math.round(blockSize));
  const imageData = ctx.getImageData(rx, ry, rw, rh);
  const data = imageData.data;

  for (let by = 0; by < rh; by += block) {
    const bh = Math.min(block, rh - by);
    for (let bx = 0; bx < rw; bx += block) {
      const bw = Math.min(block, rw - bx);
      let rSum = 0;
      let gSum = 0;
      let bSum = 0;
      let count = 0;

      for (let py = by; py < by + bh; py += 1) {
        for (let px = bx; px < bx + bw; px += 1) {
          const offset = (py * rw + px) * 4;
          rSum += data[offset] ?? 0;
          gSum += data[offset + 1] ?? 0;
          bSum += data[offset + 2] ?? 0;
          count += 1;
        }
      }

      if (count === 0) continue;
      // Add slight quantization so fine gradients cannot be inverted.
      const rAvg = Math.round(rSum / count / 8) * 8;
      const gAvg = Math.round(gSum / count / 8) * 8;
      const bAvg = Math.round(bSum / count / 8) * 8;

      for (let py = by; py < by + bh; py += 1) {
        for (let px = bx; px < bx + bw; px += 1) {
          const offset = (py * rw + px) * 4;
          data[offset] = rAvg;
          data[offset + 1] = gAvg;
          data[offset + 2] = bAvg;
          data[offset + 3] = 255;
        }
      }
    }
  }

  ctx.putImageData(imageData, rx, ry);
}

/**
 * Multi-pass separable box blur written directly into `ImageData`, without
 * relying on `ctx.filter`. Cosmetic: a blur can be inverted, never use it for
 * secrets.
 */
export function applyDestructiveSoftBlur(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  blockSize: number,
): void {
  const rx = Math.max(0, Math.floor(x));
  const ry = Math.max(0, Math.floor(y));
  const rw = Math.min(ctx.canvas.width - rx, Math.ceil(w));
  const rh = Math.min(ctx.canvas.height - ry, Math.ceil(h));
  if (rw <= 0 || rh <= 0) return;

  const radius = Math.max(6, Math.min(28, Math.round(blockSize * 0.75)));
  const imageData = ctx.getImageData(rx, ry, rw, rh);
  const src = imageData.data;
  const tmp = new Uint8ClampedArray(src.length);

  for (let pass = 0; pass < 2; pass += 1) {
    // Horizontal pass: src -> tmp
    for (let row = 0; row < rh; row += 1) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      const rowOff = row * rw;
      const win = radius * 2 + 1;
      for (let k = -radius; k <= radius; k += 1) {
        const clamped = Math.max(0, Math.min(rw - 1, k));
        const idx = (rowOff + clamped) * 4;
        rAcc += src[idx] ?? 0;
        gAcc += src[idx + 1] ?? 0;
        bAcc += src[idx + 2] ?? 0;
      }
      for (let col = 0; col < rw; col += 1) {
        const dstIdx = (rowOff + col) * 4;
        tmp[dstIdx] = Math.round(rAcc / win);
        tmp[dstIdx + 1] = Math.round(gAcc / win);
        tmp[dstIdx + 2] = Math.round(bAcc / win);
        tmp[dstIdx + 3] = 255;

        const outCol = Math.max(0, col - radius);
        const inCol = Math.min(rw - 1, col + radius + 1);
        const outIdx = (rowOff + outCol) * 4;
        const inIdx = (rowOff + inCol) * 4;
        rAcc += (src[inIdx] ?? 0) - (src[outIdx] ?? 0);
        gAcc += (src[inIdx + 1] ?? 0) - (src[outIdx + 1] ?? 0);
        bAcc += (src[inIdx + 2] ?? 0) - (src[outIdx + 2] ?? 0);
      }
    }

    // Vertical pass: tmp -> src
    for (let col = 0; col < rw; col += 1) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      const win = radius * 2 + 1;
      for (let k = -radius; k <= radius; k += 1) {
        const clamped = Math.max(0, Math.min(rh - 1, k));
        const idx = (clamped * rw + col) * 4;
        rAcc += tmp[idx] ?? 0;
        gAcc += tmp[idx + 1] ?? 0;
        bAcc += tmp[idx + 2] ?? 0;
      }
      for (let row = 0; row < rh; row += 1) {
        const dstIdx = (row * rw + col) * 4;
        src[dstIdx] = Math.round(rAcc / win);
        src[dstIdx + 1] = Math.round(gAcc / win);
        src[dstIdx + 2] = Math.round(bAcc / win);
        src[dstIdx + 3] = 255;

        const outRow = Math.max(0, row - radius);
        const inRow = Math.min(rh - 1, row + radius + 1);
        const outIdx = (outRow * rw + col) * 4;
        const inIdx = (inRow * rw + col) * 4;
        rAcc += (tmp[inIdx] ?? 0) - (tmp[outIdx] ?? 0);
        gAcc += (tmp[inIdx + 1] ?? 0) - (tmp[outIdx + 1] ?? 0);
        bAcc += (tmp[inIdx + 2] ?? 0) - (tmp[outIdx + 2] ?? 0);
      }
    }
  }

  ctx.putImageData(imageData, rx, ry);
}

/** Draws the crisp selection outline and interactive resize handles for an annotation. */
function drawSelectionHandles(ctx: CanvasRenderingContext2D, item: Annotation): void {
  const handles = getAnnotationHandles(item);
  ctx.save();
  if (
    item.kind === 'rect' ||
    item.kind === 'ellipse' ||
    item.kind === 'blur' ||
    item.kind === 'spotlight' ||
    item.kind === 'magnifier'
  ) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(item.x - 3, item.y - 3, item.w + 6, item.h + 6);
    ctx.setLineDash([]);
  }

  for (const h of handles) {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0ea5e9';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(h.x, h.y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/** Draws a crisp red dashed highlight around an annotation targeted by the Eraser tool. */
function drawEraserHighlight(ctx: CanvasRenderingContext2D, item: Annotation): void {
  ctx.save();
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 4]);
  switch (item.kind) {
    case 'rect':
    case 'ellipse':
    case 'blur':
    case 'spotlight':
    case 'magnifier':
      ctx.strokeRect(item.x - 4, item.y - 4, item.w + 8, item.h + 8);
      break;
    case 'arrow':
    case 'line':
    case 'ruler': {
      const box = normaliseBox(item.x0, item.y0, item.x1, item.y1);
      ctx.strokeRect(box.x - 8, box.y - 8, box.w + 16, box.h + 16);
      break;
    }
    case 'step':
      ctx.beginPath();
      ctx.arc(item.x, item.y, item.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'text': {
      const approxW = Math.max(60, item.text.length * item.fontSize * 0.62 + 20);
      const approxH = item.fontSize * 1.4 + 12;
      ctx.strokeRect(item.x - 10, item.y - item.fontSize - 8, approxW + 8, approxH + 8);
      break;
    }
    case 'pen':
    case 'highlighter': {
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const pt of item.points) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
      if (Number.isFinite(minX)) {
        const pad = item.kind === 'highlighter' ? item.width * 2.5 : item.width + 6;
        ctx.strokeRect(minX - pad, minY - pad, maxX - minX + pad * 2, maxY - minY + pad * 2);
      }
      break;
    }
  }
  ctx.restore();
}

/** Renders the base image + destructive blurs + spotlights + magnifiers + vectors onto `ctx`. */
export function renderAnnotations(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  width: number,
  height: number,
  annotations: readonly Annotation[],
  selectedId?: string,
  cropPreview?: CropBox,
  eraseTargetId?: string,
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);

  // Pass 1: apply all destructive blur / redaction masks straight to pixels first.
  for (const item of annotations) {
    if (item.kind !== 'blur') continue;
    const mode: BlurMode = item.mode ?? 'mosaic';
    if (mode === 'solid') {
      ctx.save();
      ctx.fillStyle = '#0c0f14';
      ctx.beginPath();
      ctx.roundRect(item.x, item.y, item.w, item.h, 4);
      ctx.fill();
      ctx.restore();
    } else if (mode === 'soft') {
      applyDestructiveSoftBlur(ctx, item.x, item.y, item.w, item.h, item.blockSize);
    } else {
      applyDestructiveBlur(ctx, item.x, item.y, item.w, item.h, item.blockSize);
    }
  }

  // Pass 2: Spotlight dimming overlay (darkens everything EXCEPT lit spotlight regions).
  const spotlights = annotations.filter(
    (a): a is SpotlightAnnotation => a.kind === 'spotlight' && a.w >= 4 && a.h >= 4,
  );
  if (spotlights.length > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    for (const spot of spotlights) {
      ctx.roundRect(spot.x, spot.y, spot.w, spot.h, 8);
    }
    ctx.fillStyle = 'rgb(8 11 16 / 0.62)';
    ctx.fill('evenodd');

    for (const spot of spotlights) {
      ctx.strokeStyle = 'rgb(255 255 255 / 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(spot.x, spot.y, spot.w, spot.h, 8);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Pass 3: Magnifier loupes (sample the current canvas so redactions stay redacted!).
  const magnifiers = annotations.filter(
    (a): a is MagnifierAnnotation => a.kind === 'magnifier' && a.w >= 12 && a.h >= 12,
  );
  if (magnifiers.length > 0) {
    for (const mag of magnifiers) {
      const cx = mag.x + mag.w / 2;
      const cy = mag.y + mag.h / 2;
      const r = Math.max(8, Math.min(mag.w, mag.h) / 2);
      const srcW = (r * 2) / mag.zoomFactor;
      const srcH = (r * 2) / mag.zoomFactor;
      const sx = Math.max(0, Math.min(width - srcW, cx - srcW / 2));
      const sy = Math.max(0, Math.min(height - srcH, cy - srcH / 2));

      ctx.save();
      ctx.shadowColor = 'rgb(0 0 0 / 0.48)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = '#0c0f14';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(source, sx, sy, srcW, srcH, cx - r, cy - r, r * 2, r * 2);
      // Re-apply any redactions overlapping the magnified region so secrets never leak.
      for (const blur of annotations) {
        if (blur.kind !== 'blur') continue;
        const bx = cx - r + (blur.x - sx) * mag.zoomFactor;
        const by = cy - r + (blur.y - sy) * mag.zoomFactor;
        const bw = blur.w * mag.zoomFactor;
        const bh = blur.h * mag.zoomFactor;
        if (bx + bw < cx - r || bx > cx + r || by + bh < cy - r || by > cy + r) continue;
        ctx.fillStyle = '#0c0f14';
        ctx.fillRect(bx, by, bw, bh);
      }
      ctx.restore();

      ctx.save();
      ctx.strokeStyle = mag.color;
      ctx.lineWidth = Math.max(3, mag.width * 0.75);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgb(255 255 255 / 0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r - Math.max(2, mag.width * 0.45), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Pass 4: draw vector shapes, arrows, lines, pen, highlighter, text, steps.
  for (const item of annotations) {
    if (item.kind === 'blur' || item.kind === 'spotlight' || item.kind === 'magnifier') continue;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const isSelected = item.id === selectedId;

    switch (item.kind) {
      case 'rect': {
        if (item.fillMode === 'tinted') {
          ctx.save();
          ctx.fillStyle = item.color;
          ctx.globalAlpha = 0.2;
          ctx.fillRect(item.x, item.y, item.w, item.h);
          ctx.restore();
        }
        ctx.strokeStyle = item.color;
        ctx.lineWidth = item.width;
        ctx.strokeRect(item.x, item.y, item.w, item.h);
        break;
      }
      case 'ellipse': {
        ctx.beginPath();
        ctx.ellipse(
          item.x + item.w / 2,
          item.y + item.h / 2,
          Math.abs(item.w) / 2,
          Math.abs(item.h) / 2,
          0,
          0,
          Math.PI * 2,
        );
        if (item.fillMode === 'tinted') {
          ctx.save();
          ctx.fillStyle = item.color;
          ctx.globalAlpha = 0.2;
          ctx.fill();
          ctx.restore();
        }
        ctx.strokeStyle = item.color;
        ctx.lineWidth = item.width;
        ctx.stroke();
        break;
      }
      case 'line': {
        ctx.shadowColor = 'rgb(0 0 0 / 0.3)';
        ctx.shadowBlur = 4;
        ctx.strokeStyle = item.color;
        ctx.lineWidth = item.width;
        ctx.beginPath();
        ctx.moveTo(item.x0, item.y0);
        ctx.lineTo(item.x1, item.y1);
        ctx.stroke();
        break;
      }
      case 'ruler': {
        const dx = Math.abs(Math.round(item.x1 - item.x0));
        const dy = Math.abs(Math.round(item.y1 - item.y0));
        const dist = Math.round(Math.hypot(item.x1 - item.x0, item.y1 - item.y0));
        const angle = Math.atan2(item.y1 - item.y0, item.x1 - item.x0);
        const capLen = Math.max(8, item.width * 2.2);
        const perpX = -Math.sin(angle) * capLen;
        const perpY = Math.cos(angle) * capLen;

        ctx.shadowColor = 'rgb(0 0 0 / 0.45)';
        ctx.shadowBlur = 4;
        ctx.strokeStyle = item.color;
        ctx.lineWidth = Math.max(2, item.width * 0.65);

        // Main dimension shaft + perpendicular end-caps
        ctx.beginPath();
        ctx.moveTo(item.x0, item.y0);
        ctx.lineTo(item.x1, item.y1);
        ctx.moveTo(item.x0 - perpX, item.y0 - perpY);
        ctx.lineTo(item.x0 + perpX, item.y0 + perpY);
        ctx.moveTo(item.x1 - perpX, item.y1 - perpY);
        ctx.lineTo(item.x1 + perpX, item.y1 + perpY);
        ctx.stroke();

        // Crisp floating pixel measurement pill at the midpoint
        const label =
          dy <= 2 ? `${dx} px` : dx <= 2 ? `${dy} px` : `${dx}×${dy} px (${dist} px)`;
        const midX = (item.x0 + item.x1) / 2;
        const midY = (item.y0 + item.y1) / 2;
        ctx.shadowBlur = 0;
        ctx.font = "600 13px 'JetBrains Mono', 'Cascadia Mono', monospace";
        const metrics = ctx.measureText(label);
        const pillW = metrics.width + 16;
        const pillH = 24;
        const pillX = midX - pillW / 2;
        const pillY = midY - pillH / 2 - 16;

        ctx.fillStyle = 'rgb(12 15 20 / 0.90)';
        ctx.beginPath();
        ctx.roundRect(pillX, pillY, pillW, pillH, 6);
        ctx.fill();

        ctx.strokeStyle = isSelected ? '#38bdf8' : item.color;
        ctx.lineWidth = isSelected ? 2 : 1.5;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, midX, pillY + pillH / 2 + 0.5);
        break;
      }
      case 'arrow': {
        const angle = Math.atan2(item.y1 - item.y0, item.x1 - item.x0);
        const headLen = Math.max(14, item.width * 3.6);
        const shaftEndX = item.x1 - Math.cos(angle) * (headLen * 0.65);
        const shaftEndY = item.y1 - Math.sin(angle) * (headLen * 0.65);

        ctx.shadowColor = 'rgb(0 0 0 / 0.35)';
        ctx.shadowBlur = 4;
        ctx.strokeStyle = item.color;
        ctx.fillStyle = item.color;
        ctx.lineWidth = item.width;

        ctx.beginPath();
        ctx.moveTo(item.x0, item.y0);
        ctx.lineTo(shaftEndX, shaftEndY);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(item.x1, item.y1);
        ctx.lineTo(
          item.x1 - headLen * Math.cos(angle - Math.PI / 6.5),
          item.y1 - headLen * Math.sin(angle - Math.PI / 6.5),
        );
        ctx.lineTo(
          item.x1 - headLen * Math.cos(angle + Math.PI / 6.5),
          item.y1 - headLen * Math.sin(angle + Math.PI / 6.5),
        );
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'pen':
      case 'highlighter': {
        if (item.points.length === 0) break;
        ctx.strokeStyle = item.color;
        ctx.lineWidth = item.kind === 'highlighter' ? item.width * 4.2 : item.width;
        ctx.globalAlpha = item.kind === 'highlighter' ? 0.38 : 1;
        ctx.beginPath();
        const first = item.points[0];
        if (first) {
          ctx.moveTo(first.x, first.y);
          for (let i = 1; i < item.points.length; i += 1) {
            const pt = item.points[i];
            if (pt) ctx.lineTo(pt.x, pt.y);
          }
          if (item.points.length === 1) {
            ctx.lineTo(first.x + 0.1, first.y + 0.1);
          }
          ctx.stroke();
        }
        break;
      }
      case 'text': {
        ctx.font = `600 ${item.fontSize}px 'Segoe UI Variable Text', 'Segoe UI', sans-serif`;
        const styleMode: TextStyleMode = item.styleMode ?? 'pill';
        if (styleMode === 'plain') {
          ctx.lineWidth = Math.max(3, item.fontSize * 0.14);
          ctx.strokeStyle = item.color === '#0f172a' ? 'rgb(255 255 255 / 0.9)' : 'rgb(12 15 20 / 0.85)';
          ctx.strokeText(item.text, item.x, item.y);
          ctx.fillStyle = item.color;
          ctx.fillText(item.text, item.x, item.y);
          if (isSelected) {
            const metrics = ctx.measureText(item.text);
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2;
            ctx.setLineDash([6, 4]);
            ctx.strokeRect(
              item.x - 6,
              item.y - item.fontSize - 4,
              metrics.width + 12,
              item.fontSize * 1.35 + 8,
            );
          }
        } else {
          const metrics = ctx.measureText(item.text);
          const padX = 10;
          const padY = 6;
          const boxW = metrics.width + padX * 2;
          const boxH = item.fontSize * 1.25 + padY * 2;
          const boxX = item.x - padX;
          const boxY = item.y - item.fontSize - padY * 0.6;

          ctx.fillStyle = item.color === '#0f172a' ? 'rgb(255 255 255 / 0.92)' : 'rgb(12 15 20 / 0.84)';
          ctx.beginPath();
          ctx.roundRect(boxX, boxY, boxW, boxH, 8);
          ctx.fill();

          ctx.strokeStyle = isSelected ? '#38bdf8' : item.color;
          ctx.lineWidth = isSelected ? 2.5 : 1.5;
          ctx.stroke();

          ctx.fillStyle = item.color;
          ctx.fillText(item.text, item.x, item.y);
        }
        break;
      }
      case 'step': {
        ctx.shadowColor = 'rgb(0 0 0 / 0.4)';
        ctx.shadowBlur = 8;
        ctx.fillStyle = item.color;
        ctx.beginPath();
        ctx.arc(item.x, item.y, item.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.strokeStyle = isSelected ? '#38bdf8' : '#ffffff';
        ctx.lineWidth = isSelected ? 3.5 : 2.5;
        ctx.stroke();

        ctx.fillStyle =
          item.color === '#ffffff' || item.color === '#f59e0b' ? '#0c0f14' : '#ffffff';
        ctx.font = `700 ${Math.round(item.radius * 1.15)}px 'Cascadia Mono', 'Segoe UI', monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(item.number), item.x, item.y + 1);
        break;
      }
    }

    ctx.restore();
  }

  // Pass 5: draw selection outline & interactive resize handles on the selected object.
  if (selectedId) {
    const selected = annotations.find((a) => a.id === selectedId);
    if (selected) {
      drawSelectionHandles(ctx, selected);
    }
  }

  // Pass 5b: highlight the exact annotation targeted by the Eraser hover.
  if (eraseTargetId) {
    const target = annotations.find((a) => a.id === eraseTargetId);
    if (target) {
      drawEraserHighlight(ctx, target);
    }
  }

  // Pass 6: non-destructive crop preview dimming overlay (only during editing).
  if (cropPreview && cropPreview.w >= 8 && cropPreview.h >= 8) {
    ctx.save();
    ctx.fillStyle = 'rgb(0 0 0 / 0.55)';
    ctx.fillRect(0, 0, width, cropPreview.y);
    ctx.fillRect(0, cropPreview.y + cropPreview.h, width, height - (cropPreview.y + cropPreview.h));
    ctx.fillRect(0, cropPreview.y, cropPreview.x, cropPreview.h);
    ctx.fillRect(
      cropPreview.x + cropPreview.w,
      cropPreview.y,
      width - (cropPreview.x + cropPreview.w),
      cropPreview.h,
    );

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(cropPreview.x, cropPreview.y, cropPreview.w, cropPreview.h);
    ctx.restore();
  }
}

/** Computes output dimensions after applying Mode Vitrine / Beautify padding. */
export function computeBeautifiedDimensions(
  width: number,
  height: number,
  options: BeautifyOptions,
): { readonly width: number; readonly height: number } {
  if (!options.enabled) return { width, height };
  return {
    width: width + options.padding * 2,
    height: height + options.padding * 2,
  };
}

/**
 * Wraps a rendered screenshot canvas inside a presentation-ready Beautify
 * frame (gradient backdrop, soft elevation shadow, rounded corners, subtle rim).
 */
export function renderBeautifiedFrame(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  options: BeautifyOptions,
): void {
  const pad = options.padding;
  const totalW = srcWidth + pad * 2;
  const totalH = srcHeight + pad * 2;
  const bg = BEAUTIFY_BACKGROUNDS.find((entry) => entry.id === options.backgroundId);
  const stops: readonly [string, string, string] = bg?.stops ?? ['#0f172a', '#1e3a5f', '#0c4a6e'];

  ctx.clearRect(0, 0, totalW, totalH);

  // Diagonal gradient backdrop
  const grad = ctx.createLinearGradient(0, 0, totalW, totalH);
  grad.addColorStop(0, stops[0]);
  grad.addColorStop(0.52, stops[1]);
  grad.addColorStop(1, stops[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, totalW, totalH);

  // Subtle top-left radial glow for studio depth
  const sheen = ctx.createRadialGradient(
    totalW * 0.22,
    totalH * 0.15,
    12,
    totalW * 0.22,
    totalH * 0.15,
    Math.max(totalW, totalH) * 0.68,
  );
  sheen.addColorStop(0, 'rgb(255 255 255 / 0.16)');
  sheen.addColorStop(1, 'rgb(255 255 255 / 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, totalW, totalH);

  const r = options.radius;

  // Multi-layered soft drop shadow
  if (options.shadow) {
    ctx.save();
    ctx.shadowColor = 'rgb(6 10 22 / 0.42)';
    ctx.shadowBlur = Math.max(24, Math.round(pad * 0.72));
    ctx.shadowOffsetY = Math.max(8, Math.round(pad * 0.26));
    ctx.fillStyle = '#0c0f14';
    ctx.beginPath();
    ctx.roundRect(pad, pad, srcWidth, srcHeight, r);
    ctx.fill();
    ctx.restore();
  }

  // Clipped rounded screenshot
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pad, pad, srcWidth, srcHeight, r);
  ctx.clip();
  ctx.drawImage(source, pad, pad, srcWidth, srcHeight);
  ctx.restore();

  // Crisp translucent 1px glass inner rim
  if (options.insetBorder) {
    ctx.save();
    ctx.strokeStyle = 'rgb(255 255 255 / 0.26)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(pad + 0.75, pad + 0.75, srcWidth - 1.5, srcHeight - 1.5, r);
    ctx.stroke();
    ctx.restore();
  }
}
