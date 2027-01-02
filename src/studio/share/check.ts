/**
 * What « Partager » reads again before a capture leaves. It looks at the saved files,
 * so a mask counts only once it is saved.
 */

import type { SecretScanResult, TrayItem } from '../api';
import { isFilm } from '../film/source';

export interface ShareCheck {
  /** Exactly what was checked, and so exactly what may be shared. */
  readonly ids: readonly string[];
  /** The captures where something that looks like a secret can still be read. */
  readonly found: readonly { readonly item: TrayItem; readonly kinds: readonly string[] }[];
  /** How many could not be read again: no text reader, a GIF or a video. */
  readonly unread: number;
}

export async function checkBeforeSharing(
  items: readonly TrayItem[],
  detect: (id: string) => Promise<SecretScanResult>,
): Promise<ShareCheck> {
  const found: { item: TrayItem; kinds: readonly string[] }[] = [];
  let unread = 0;
  // One at a time: each reading already uses several threads.
  for (const item of items) {
    if (isFilm(item)) {
      unread += 1;
      continue;
    }
    try {
      const { boxes } = await detect(item.id);
      if (boxes.length > 0) found.push({ item, kinds: [...new Set(boxes.map((box) => box.kind))] });
    } catch (error: unknown) {
      console.error('[cliche] share: a capture could not be read again', error);
      unread += 1;
    }
  }
  return { ids: items.map((item) => item.id), found, unread };
}

export function isClear(check: ShareCheck): boolean {
  return check.found.length === 0 && check.unread === 0;
}

/** Ctrl+E. Alone, E is the eraser; AltGr+E writes « € ». */
export function isShareKey(event: KeyboardEvent): boolean {
  return event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'e';
}
