import { describe, expect, it } from 'vitest';

import { isPrintKey } from './key';

const key = (init: Partial<KeyboardEvent>): KeyboardEvent =>
  ({ ctrlKey: false, metaKey: false, altKey: false, key: 'p', ...init }) as KeyboardEvent;

describe('isPrintKey', () => {
  it('takes Ctrl+P and Cmd+P, capital or not', () => {
    expect(isPrintKey(key({ ctrlKey: true }))).toBe(true);
    expect(isPrintKey(key({ metaKey: true, key: 'P' }))).toBe(true);
  });

  it('leaves the pen (P), AltGr+P and other keys alone', () => {
    expect(isPrintKey(key({}))).toBe(false);
    expect(isPrintKey(key({ ctrlKey: true, altKey: true }))).toBe(false);
    expect(isPrintKey(key({ ctrlKey: true, key: 's' }))).toBe(false);
  });
});
