/**
 * Pure annotation model, undo/redo history, hit-testing, and high-DPI Canvas 2D
 * renderer with TRUE destructive pixelation/blur for privacy redaction.
 */

export type ToolKind =
  | 'select'
  | 'arrow'
  | 'rect'
  | 'ellipse'
  | 'pen'
  | 'highlighter'
  | 'text'
  | 'step'
  | 'blur'
  | 'crop';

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

export interface RectAnnotation extends BaseAnnotation {
  readonly kind: 'rect';
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface EllipseAnnotation extends BaseAnnotation {
  readonly kind: 'ellipse';
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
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
}

export type Annotation =
  | ArrowAnnotation
  | RectAnnotation
  | EllipseAnnotation
  | PathAnnotation
  | TextAnnotation
  | StepAnnotation
  | BlurAnnotation;

export interface EditorHistory {
  readonly past: readonly (readonly Annotation[])[];
  readonly present: readonly Annotation[];
  readonly future: readonly (readonly Annotation[])[];
}

export const ANNOTATION_COLORS = [
  { id: 'coral', label: 'Rouge', value: '#ef4444' },
  { id: 'cyan', label: 'Cyan', value: '#0ea5e9' },
  { id: 'amber', label: 'Ambre', value: '#f59e0b' },
  { id: 'emerald', label: 'Vert', value: '#10b981' },
  { id: 'violet', label: 'Violet', value: '#8b5cf6' },
  { id: 'ink', label: 'Blanc', value: '#ffffff' },
] as const;

export const STROKE_WEIGHTS = [
  { id: 'sm', label: 'Fin', width: 3 },
  { id: 'md', label: 'Moyen', width: 5 },
  { id: 'lg', label: 'Épais', width: 9 },
] as const;

const MAX_HISTORY = 60;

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

export function translateAnnotation(item: Annotation, dx: number, dy: number): Annotation {
  switch (item.kind) {
    case 'arrow':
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
          point.x >= item.x - 6 &&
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
      case 'blur': {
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
      case 'arrow': {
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
 * Applies DESTRUCTIVE block pixelation directly on the canvas ImageData so the
 * masked region's original pixels are averaged and irrecoverably destroyed.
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

/** Renders the base image + destructive blurs + all vector annotations onto `ctx`. */
export function renderAnnotations(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  width: number,
  height: number,
  annotations: readonly Annotation[],
  selectedId?: string,
  cropPreview?: CropBox,
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);

  // Pass 1: apply all destructive blur / redaction masks straight to pixels first.
  for (const item of annotations) {
    if (item.kind === 'blur') {
      applyDestructiveBlur(ctx, item.x, item.y, item.w, item.h, item.blockSize);
      if (item.id === selectedId) {
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(item.x, item.y, item.w, item.h);
        ctx.restore();
      }
    }
  }

  // Pass 2: draw vector shapes, arrows, freehand pen, highlighter, text, steps.
  for (const item of annotations) {
    if (item.kind === 'blur') continue;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const isSelected = item.id === selectedId;

    switch (item.kind) {
      case 'rect': {
        ctx.strokeStyle = item.color;
        ctx.lineWidth = item.width;
        ctx.strokeRect(item.x, item.y, item.w, item.h);
        if (isSelected) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.strokeRect(item.x - 4, item.y - 4, item.w + 8, item.h + 8);
        }
        break;
      }
      case 'ellipse': {
        ctx.strokeStyle = item.color;
        ctx.lineWidth = item.width;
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
        ctx.stroke();
        if (isSelected) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.strokeRect(item.x - 4, item.y - 4, item.w + 8, item.h + 8);
        }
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

        if (isSelected) {
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#38bdf8';
          ctx.beginPath();
          ctx.arc(item.x0, item.y0, 5, 0, Math.PI * 2);
          ctx.arc(item.x1, item.y1, 5, 0, Math.PI * 2);
          ctx.fill();
        }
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
        const metrics = ctx.measureText(item.text);
        const padX = 10;
        const padY = 6;
        const boxW = metrics.width + padX * 2;
        const boxH = item.fontSize * 1.25 + padY * 2;
        const boxX = item.x - padX;
        const boxY = item.y - item.fontSize - padY * 0.6;

        ctx.fillStyle = 'rgb(12 15 20 / 0.84)';
        ctx.beginPath();
        ctx.roundRect(boxX, boxY, boxW, boxH, 8);
        ctx.fill();

        ctx.strokeStyle = isSelected ? '#38bdf8' : item.color;
        ctx.lineWidth = isSelected ? 2.5 : 1.5;
        ctx.stroke();

        ctx.fillStyle = item.color === '#ffffff' ? '#ffffff' : item.color;
        ctx.fillText(item.text, item.x, item.y);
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

        ctx.fillStyle = item.color === '#ffffff' || item.color === '#f59e0b' ? '#0c0f14' : '#ffffff';
        ctx.font = `700 ${Math.round(item.radius * 1.15)}px 'Cascadia Mono', 'Segoe UI', monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(item.number), item.x, item.y + 1);
        break;
      }
    }

    ctx.restore();
  }

  // Pass 3: non-destructive crop preview dimming overlay (only during editing).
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
