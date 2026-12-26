import { describe, expect, it } from 'vitest';

import { describeAiRisk, isTooBigForAi } from './ai-limits';

const usual = { width: 1920, height: 1080, bytes: 400_000 };

describe('isTooBigForAi', () => {
  it('leaves a usual capture alone, and one right at the limit', () => {
    expect(isTooBigForAi(usual)).toBe(false);
    expect(isTooBigForAi({ width: 8000, height: 8000, bytes: 10_000_000 })).toBe(false);
  });

  it('flags a long page and a heavy file', () => {
    expect(isTooBigForAi({ ...usual, height: 8001 })).toBe(true);
    expect(isTooBigForAi({ ...usual, width: 8001 })).toBe(true);
    expect(isTooBigForAi({ ...usual, bytes: 10_000_001 })).toBe(true);
  });
});

describe('describeAiRisk', () => {
  it('says nothing about a batch any assistant takes', () => {
    expect(describeAiRisk([])).toBeNull();
    expect(describeAiRisk(Array.from({ length: 20 }, () => usual))).toBeNull();
  });

  it('counts the images that are too big', () => {
    const long = { ...usual, height: 12_000 };
    expect(describeAiRisk([usual, long])).toContain('1 image de ce lot est trop grande');
    expect(describeAiRisk([long, long])).toContain('2 images de ce lot sont trop grandes');
  });

  it('warns about too many images, even small ones', () => {
    expect(describeAiRisk(Array.from({ length: 21 }, () => usual))).toContain('21 images');
  });
});
