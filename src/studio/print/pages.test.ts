import { describe, expect, it } from 'vitest';

import { PAGE_RATIO, planPrint } from './pages';

describe('planPrint', () => {
  it('turns the page for a wide image, and keeps it on one page', () => {
    expect(planPrint(1920, 1080)).toEqual({
      orientation: 'landscape',
      slices: [{ y: 0, height: 1080 }],
    });
  });

  it('keeps an ordinary tall or square image whole', () => {
    expect(planPrint(800, 1600).slices).toEqual([{ y: 0, height: 1600 }]);
    expect(planPrint(500, 500).orientation).toBe('portrait');
  });

  it('spreads a scrolling capture over pages that miss nothing and all fit', () => {
    const [width, height] = [1200, 20000];
    const { orientation, slices } = planPrint(width, height);
    expect(orientation).toBe('portrait');
    expect(slices.length).toBeGreaterThan(10);
    expect(slices[0]?.y).toBe(0);
    for (const [index, slice] of slices.entries()) {
      expect(slice.height).toBeGreaterThan(0);
      expect(slice.height / width).toBeLessThanOrEqual(PAGE_RATIO);
      const next = slices[index + 1];
      if (next) expect(next.y).toBeLessThan(slice.y + slice.height);
      else expect(slice.y + slice.height).toBe(height);
    }
  });

  it('ends, even for a one pixel wide image', () => {
    expect(planPrint(1, 50).slices.at(-1)).toEqual({ y: 49, height: 1 });
  });
});
