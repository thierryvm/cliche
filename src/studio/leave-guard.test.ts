import { describe, expect, it, vi } from 'vitest';

import app from '../App.tsx?raw';
import { leaveThrough, registerLeaveGuard } from './leave-guard';

describe('leaving a screen', () => {
  it('leaves at once when nobody objects', () => {
    const leave = vi.fn();
    leaveThrough(leave);
    expect(leave).toHaveBeenCalledOnce();
  });

  it('waits while the editor holds unsaved work, then lets go of it', () => {
    let held: (() => void) | null = null;
    const release = registerLeaveGuard((leave) => {
      held = leave;
      return true;
    });

    const leave = vi.fn();
    leaveThrough(leave);
    expect(leave).not.toHaveBeenCalled();
    expect(held).toBe(leave);

    release();
    leaveThrough(leave);
    expect(leave).toHaveBeenCalledOnce();
  });

  it('is not disarmed by an editor that has already been replaced', () => {
    const releaseOld = registerLeaveGuard(() => true);
    const releaseNew = registerLeaveGuard(() => true);
    releaseOld();
    const leave = vi.fn();
    leaveThrough(leave);
    expect(leave).not.toHaveBeenCalled();
    releaseNew();
  });

  it('covers every way out of the window: no screen change goes around it', () => {
    // Two assignments: the one in `goTo`, and « Installer maintenant », which
    // also arms the installation. Both run inside `leaveThrough`.
    const jumps = app.match(/window\.location\.hash = /g) ?? [];
    expect(jumps).toHaveLength(2);
    expect(app.match(/leaveThrough\(\(\) => \{/g) ?? []).toHaveLength(jumps.length);
  });
});
