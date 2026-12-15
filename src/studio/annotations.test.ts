import { describe, expect, it } from 'vitest';

import {
  BEAUTIFY_BACKGROUNDS,
  DEFAULT_BEAUTIFY,
  commitHistory,
  computeBeautifiedDimensions,
  constrainBoxPoint,
  constrainLinePoint,
  createHistory,
  cursorForHandle,
  getAnnotationHandles,
  hitTestAnnotation,
  hitTestHandle,
  nextStepNumber,
  normaliseBox,
  patchAnnotation,
  redoHistory,
  resizeAnnotationByHandle,
  rgbToHex,
  translateAnnotation,
  undoHistory,
} from './annotations';
import type { Annotation, MagnifierAnnotation, RectAnnotation, TextAnnotation } from './annotations';

const SAMPLE_ARROW: Annotation = {
  id: 'a1',
  kind: 'arrow',
  color: '#ef4444',
  width: 5,
  x0: 10,
  y0: 10,
  x1: 110,
  y1: 10,
};

const SAMPLE_STEP: Annotation = {
  id: 's1',
  kind: 'step',
  color: '#0ea5e9',
  width: 5,
  x: 200,
  y: 200,
  number: 2,
  radius: 18,
};

const SAMPLE_RECT: RectAnnotation = {
  id: 'r1',
  kind: 'rect',
  color: '#10b981',
  width: 5,
  x: 40,
  y: 50,
  w: 120,
  h: 80,
  fillMode: 'outline',
};

const SAMPLE_TEXT: TextAnnotation = {
  id: 't1',
  kind: 'text',
  color: '#ffffff',
  width: 5,
  x: 100,
  y: 120,
  text: 'Bug ici',
  fontSize: 21,
  styleMode: 'pill',
};

const SAMPLE_MAG: MagnifierAnnotation = {
  id: 'm1',
  kind: 'magnifier',
  color: '#0ea5e9',
  width: 5,
  x: 60,
  y: 60,
  w: 100,
  h: 100,
  zoomFactor: 2,
};

describe('annotation history', () => {
  it('supports undo and redo across commits and clears redo on new edits', () => {
    let history = createHistory();
    history = commitHistory(history, [SAMPLE_ARROW]);
    history = commitHistory(history, [SAMPLE_ARROW, SAMPLE_STEP]);

    expect(history.present).toHaveLength(2);

    history = undoHistory(history);
    expect(history.present).toEqual([SAMPLE_ARROW]);
    expect(history.future).toHaveLength(1);

    history = redoHistory(history);
    expect(history.present).toEqual([SAMPLE_ARROW, SAMPLE_STEP]);

    history = undoHistory(history);
    history = commitHistory(history, [SAMPLE_STEP]);
    expect(history.future).toHaveLength(0);
    expect(history.present).toEqual([SAMPLE_STEP]);
  });
});

describe('annotation geometry helpers', () => {
  it('computes the next step badge number cleanly', () => {
    expect(nextStepNumber([])).toBe(1);
    expect(nextStepNumber([SAMPLE_ARROW])).toBe(1);
    expect(nextStepNumber([SAMPLE_ARROW, SAMPLE_STEP])).toBe(3);
  });

  it('normalises inverted drag rectangles', () => {
    expect(normaliseBox(120, 80, 20, 30)).toEqual({ x: 20, y: 30, w: 100, h: 50 });
  });

  it('translates annotations by delta', () => {
    const moved = translateAnnotation(SAMPLE_ARROW, 15, -5);
    expect(moved).toMatchObject({ x0: 25, y0: 5, x1: 125, y1: 5 });
  });

  it('hit-tests top-most shapes accurately', () => {
    const items: readonly Annotation[] = [SAMPLE_ARROW, SAMPLE_STEP];
    expect(hitTestAnnotation(items, { x: 60, y: 12 })).toBe('a1');
    expect(hitTestAnnotation(items, { x: 205, y: 198 })).toBe('s1');
    expect(hitTestAnnotation(items, { x: 500, y: 500 })).toBeUndefined();
  });

  it('snaps lines to 45-degree increments and locks boxes to 1:1 with Shift', () => {
    const horizontal = constrainLinePoint({ x: 100, y: 100 }, { x: 200, y: 112 });
    expect(Math.round(horizontal.y)).toBe(100);
    expect(horizontal.x).toBeGreaterThan(190);

    const diagonal = constrainLinePoint({ x: 0, y: 0 }, { x: 95, y: 100 });
    expect(Math.round(diagonal.x)).toBe(Math.round(diagonal.y));

    const square = constrainBoxPoint({ x: 50, y: 50 }, { x: 150, y: 90 });
    expect(square).toEqual({ x: 150, y: 150 });
  });
});

describe('resize handles and post-draw live editing', () => {
  it('exposes 8 handles for boxes and 2 handles for arrows/lines', () => {
    expect(getAnnotationHandles(SAMPLE_RECT)).toHaveLength(8);
    expect(getAnnotationHandles(SAMPLE_ARROW)).toHaveLength(2);
    expect(hitTestHandle(SAMPLE_RECT, { x: 160, y: 130 })).toBe('se');
    expect(cursorForHandle('se')).toBe('nwse-resize');
    expect(cursorForHandle('n')).toBe('ns-resize');
  });

  it('resizes boxes and arrow endpoints cleanly with minimum bounds', () => {
    const grown = resizeAnnotationByHandle(SAMPLE_RECT, 'se', { x: 240, y: 200 }, false);
    expect(grown).toMatchObject({ x: 40, y: 50, w: 200, h: 150 });

    const clamped = resizeAnnotationByHandle(SAMPLE_RECT, 'nw', { x: 500, y: 500 }, false);
    expect(clamped.kind === 'rect' && clamped.w).toBeGreaterThanOrEqual(8);
    expect(clamped.kind === 'rect' && clamped.h).toBeGreaterThanOrEqual(8);

    const arrowMoved = resizeAnnotationByHandle(SAMPLE_ARROW, 'end', { x: 110, y: 110 }, true);
    expect(arrowMoved).toMatchObject({ x0: 10, y0: 10 });
  });

  it('keeps magnifier loupes square when resized', () => {
    const resized = resizeAnnotationByHandle(SAMPLE_MAG, 'se', { x: 220, y: 140 }, false);
    expect(resized.kind === 'magnifier' && resized.w).toBe(resized.kind === 'magnifier' && resized.h);
  });

  it('patches color, fill mode, blur mode, magnifier zoom, and text in-place', () => {
    const tinted = patchAnnotation(SAMPLE_RECT, { color: '#8b5cf6', fillMode: 'tinted' });
    expect(tinted).toMatchObject({ color: '#8b5cf6', fillMode: 'tinted' });

    const reworded = patchAnnotation(SAMPLE_TEXT, { text: 'Corrigé', textStyle: 'plain' });
    expect(reworded).toMatchObject({ text: 'Corrigé', styleMode: 'plain' });

    const zoomed = patchAnnotation(SAMPLE_MAG, { zoomFactor: 3 });
    expect(zoomed).toMatchObject({ zoomFactor: 3 });
  });
});

describe('Beautify (Mode Vitrine) framing math', () => {
  it('leaves dimensions untouched when disabled and adds symmetric padding when enabled', () => {
    expect(computeBeautifiedDimensions(800, 600, DEFAULT_BEAUTIFY)).toEqual({
      width: 800,
      height: 600,
    });
    expect(
      computeBeautifiedDimensions(800, 600, { ...DEFAULT_BEAUTIFY, enabled: true, padding: 56 }),
    ).toEqual({
      width: 912,
      height: 712,
    });
    expect(BEAUTIFY_BACKGROUNDS).toHaveLength(12);
  });

  it('converts sampled eyedropper RGB bytes to uppercase HEX cleanly', () => {
    expect(rgbToHex(14, 165, 233)).toBe('#0EA5E9');
    expect(rgbToHex(0, 0, 0)).toBe('#000000');
    expect(rgbToHex(255, 255, 255)).toBe('#FFFFFF');
    expect(rgbToHex(-10, 300, 127.6)).toBe('#00FF80');
  });

  it('supports moving, resizing, and hit-testing pixel ruler annotations', () => {
    const ruler: Annotation = {
      id: 'ruler-1',
      kind: 'ruler',
      color: '#0ea5e9',
      width: 3,
      x0: 20,
      y0: 40,
      x1: 220,
      y1: 40,
    };
    expect(hitTestAnnotation([ruler], { x: 120, y: 40 })).toBe('ruler-1');
    expect(getAnnotationHandles(ruler)).toHaveLength(2);
    const moved = translateAnnotation(ruler, 10, 15);
    expect(moved).toMatchObject({ x0: 30, y0: 55, x1: 230, y1: 55 });
    const resized = resizeAnnotationByHandle(ruler, 'end', { x: 300, y: 48 }, true);
    expect(resized.kind).toBe('ruler');
    if (resized.kind === 'ruler') {
      expect(resized.y1).toBe(40);
      expect(resized.x1).toBeGreaterThan(299);
    }
  });
});
