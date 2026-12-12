import { describe, expect, it } from 'vitest';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  clampZoom,
  computeAnchoredScroll,
  nextStepZoom,
  nextWheelZoom,
} from './zoom';

describe('editor cursor-centered zoom math', () => {
  it('clamps zoom strictly within [MIN_ZOOM, MAX_ZOOM]', () => {
    expect(clampZoom(0.01)).toBe(MIN_ZOOM);
    expect(clampZoom(12)).toBe(MAX_ZOOM);
    expect(clampZoom(1.5)).toBe(1.5);
  });

  it('zooms smoothly in and out via multiplicative wheel steps', () => {
    const zoomedIn = nextWheelZoom(1, -100);
    expect(zoomedIn).toBeGreaterThan(1.1);
    expect(zoomedIn).toBeLessThan(1.25);

    const back = nextWheelZoom(zoomedIn, 100);
    expect(Math.abs(back - 1)).toBeLessThan(0.01);
  });

  it('keeps the exact image pixel pinned beneath the mouse cursor after zooming', () => {
    // 2000x1000 screenshot zoomed to 200% (4000x2000), cursor over bottom-right area (img 1500, 800)
    const { scrollLeft, scrollTop } = computeAnchoredScroll({
      anchor: {
        imgX: 1500,
        imgY: 800,
        pointerInStageX: 400,
        pointerInStageY: 300,
      },
      bitmapWidth: 2000,
      bitmapHeight: 1000,
      canvasOffsetLeftInScroll: 16,
      canvasOffsetTopInScroll: 16,
      newCanvasWidth: 4000,
      newCanvasHeight: 2000,
    });

    // 16 + (1500/2000)*4000 - 400 = 16 + 3000 - 400 = 2616
    expect(scrollLeft).toBe(2616);
    // 16 + (800/1000)*2000 - 300 = 16 + 1600 - 300 = 1316
    expect(scrollTop).toBe(1316);
  });

  it('steps cleanly by 25% for toolbar + / - buttons', () => {
    expect(nextStepZoom(1, 1)).toBe(1.25);
    expect(nextStepZoom(1, -1)).toBe(0.75);
  });

  it('ignores zero vertical wheel delta so horizontal scroll never zooms', () => {
    expect(nextWheelZoom(1.5, 0)).toBe(1.5);
  });

  it('never enlarges a large screenshot whose Fit scale is below MIN_ZOOM', () => {
    expect(nextWheelZoom(0.15, 100)).toBeLessThanOrEqual(0.15);
    expect(nextStepZoom(0.15, -1)).toBeLessThanOrEqual(0.15);
  });
});
