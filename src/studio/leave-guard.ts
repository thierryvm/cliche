/**
 * One question before leaving the editor.
 *
 * The editor lives inside the capture screen, and the tabs live in the window:
 * going to « Aide » unmounted the editor and every mask that was not saved, and
 * the unmasked capture stayed in the tray, ready to be pasted. So whatever is
 * about to leave asks here first, and the editor may answer « not yet ».
 */

export type LeaveGuard = (leave: () => void) => boolean;

let guard: LeaveGuard | null = null;

/**
 * Installs the guard, and returns what removes it. The guard returns `true` when
 * it takes over: it then owns `leave`, and calls it once the person has chosen.
 */
export function registerLeaveGuard(next: LeaveGuard): () => void {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}

/** Leaves now, unless the editor has something to say first. */
export function leaveThrough(leave: () => void): void {
  if (guard?.(leave)) return;
  leave();
}
