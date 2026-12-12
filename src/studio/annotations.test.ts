import { describe, expect, it } from 'vitest';

import {
  commitHistory,
  createHistory,
  hitTestAnnotation,
  nextStepNumber,
  normaliseBox,
  redoHistory,
  translateAnnotation,
  undoHistory,
} from './annotations';
import type { Annotation } from './annotations';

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
});
