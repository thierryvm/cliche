import { describe, expect, it } from 'vitest';

import undoRs from '../../src-tauri/src/tray/undo.rs?raw';
import { TOAST_LONG_MS, toastDuration } from './toast';

describe('toastDuration', () => {
  it('leaves time to read a failure and to undo a deletion', () => {
    const short = toastDuration({ tone: 'success', text: 'ok' });
    expect(toastDuration({ tone: 'danger', text: 'no' })).toBeGreaterThan(short);
    expect(toastDuration({ tone: 'success', text: 'ok', undo: () => {} })).toBeGreaterThan(short);
  });

  it('never offers to undo once the file is gone', () => {
    const grace = Number(/GRACE: Duration = Duration::from_secs\((\d+)\)/.exec(undoRs)?.[1]);
    expect(grace * 1000).toBeGreaterThan(TOAST_LONG_MS);
  });
});
