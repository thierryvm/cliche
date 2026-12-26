/** How long a message stays: one to read or to act on needs more than a « done ». */

export interface Toast {
  readonly tone: 'success' | 'danger';
  readonly text: string;
  /** Offered as « Annuler » while the message is shown. */
  readonly undo?: () => void;
}

const TOAST_SHORT_MS = 3200;
/** Shorter than the ten seconds Rust waits before a deleted file is gone (`undo.rs`). */
export const TOAST_LONG_MS = 8000;

export function toastDuration(toast: Toast): number {
  return toast.tone === 'danger' || toast.undo ? TOAST_LONG_MS : TOAST_SHORT_MS;
}
