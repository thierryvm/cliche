/**
 * How a capture is laid out on paper. Pure numbers, so that it can be tested
 * without a printer.
 */

export type Orientation = 'portrait' | 'landscape';

/** A band of the image, in its own pixels: the whole image, or one page of a long one. */
export interface PageSlice {
  readonly y: number;
  readonly height: number;
}

export interface PrintPlan {
  readonly orientation: Orientation;
  readonly slices: readonly PageSlice[];
}

/**
 * Height over width of the printable area. US Letter, the squattest of the usual
 * papers, with the margins of `print.css`: what fits there fits on A4 too.
 */
export const PAGE_RATIO = 1.32;

/** Above this, one page would shrink the text too much to be read. */
export const LONG_IMAGE_RATIO = 2.2;

/** Repeated from one page to the next, so that a line cut in two is whole on one of them. */
const OVERLAP_RATIO = 0.03;

export function planPrint(width: number, height: number): PrintPlan {
  if (width > height) {
    return { orientation: 'landscape', slices: [{ y: 0, height }] };
  }
  if (height / width <= LONG_IMAGE_RATIO) {
    return { orientation: 'portrait', slices: [{ y: 0, height }] };
  }

  const pageHeight = Math.max(1, Math.floor(width * PAGE_RATIO));
  const step = Math.max(1, pageHeight - Math.round(width * OVERLAP_RATIO));
  const slices: PageSlice[] = [];
  for (let y = 0; ; y += step) {
    const left = height - y;
    slices.push({ y, height: Math.min(pageHeight, left) });
    if (left <= pageHeight) break;
  }
  return { orientation: 'portrait', slices };
}
