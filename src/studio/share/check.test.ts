import { describe, expect, it, vi } from 'vitest';

import type { SecretScanResult, TrayItem } from '../api';
import { checkBeforeSharing, isClear, isShareKey } from './check';

const item = (id: string, source = 'region') => ({ id, source, label: id }) as TrayItem;
const scan = (...kinds: string[]): SecretScanResult => ({
  boxes: kinds.map((kind) => ({ kind, x: 0, y: 0, w: 1, h: 1 })),
  engine: 'test',
  wordsScanned: 1,
});

describe('checkBeforeSharing', () => {
  it('lets clean captures go, in the order they were chosen', async () => {
    const check = await checkBeforeSharing([item('b'), item('a')], async () => scan());
    expect(check.ids).toEqual(['b', 'a']);
    expect(isClear(check)).toBe(true);
  });

  it('names each kind of secret once, on the capture that shows it', async () => {
    const check = await checkBeforeSharing([item('a'), item('b')], async (id) =>
      id === 'b' ? scan('E-mail', 'E-mail', 'IBAN') : scan(),
    );
    expect(check.found.map((one) => [one.item.id, one.kinds])).toEqual([['b', ['E-mail', 'IBAN']]]);
    expect(isClear(check)).toBe(false);
  });

  it('never takes a failed reading, a GIF or a video, for a clean one', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const detect = vi.fn(async () => Promise.reject(new Error('no reader')));
    const check = await checkBeforeSharing([item('a'), item('g', 'gif'), item('v', 'video')], detect);
    expect(check.unread).toBe(3);
    expect(isClear(check)).toBe(false);
    expect(detect).toHaveBeenCalledTimes(1);
  });
});

describe('isShareKey', () => {
  const key = (init: Partial<KeyboardEvent>) =>
    ({ ctrlKey: false, altKey: false, shiftKey: false, key: 'e', ...init }) as KeyboardEvent;

  it('takes Ctrl+E, and leaves the eraser and the euro sign alone', () => {
    expect(isShareKey(key({ ctrlKey: true, key: 'E' }))).toBe(true);
    expect(isShareKey(key({}))).toBe(false);
    expect(isShareKey(key({ ctrlKey: true, altKey: true }))).toBe(false);
  });
});
