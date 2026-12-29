/** « Partager »: reads the captures again, warns if needed, then opens the share window. */

import { useEffect, useRef, useState } from 'react';

import { detectTraySecrets, shareTrayItems } from '../api';
import type { TrayItem } from '../api';
import { checkBeforeSharing, isClear, isShareKey } from './check';
import type { ShareCheck } from './check';

interface UseShareParams {
  readonly items: readonly TrayItem[];
  /** Whether Ctrl+E may share now: not under the editor, nor under a dialog. */
  readonly listening: boolean;
  readonly busy: boolean;
  readonly setBusy: (busy: boolean) => void;
  readonly onError: (message: string) => void;
}

export function useShare({ items, listening, busy, setBusy, onError }: UseShareParams) {
  const [warning, setWarning] = useState<ShareCheck | null>(null);

  const open = async (ids: readonly string[]) => {
    setWarning(null);
    try {
      await shareTrayItems(ids);
    } catch (error: unknown) {
      onError(error instanceof Error ? error.message : String(error));
    }
  };

  const share = async () => {
    if (busy || items.length === 0) return;
    setBusy(true);
    setWarning(null);
    try {
      const check = await checkBeforeSharing(items, detectTraySecrets);
      if (isClear(check)) await open(check.ids);
      else setWarning(check);
    } finally {
      setBusy(false);
    }
  };

  // Another choice, or a mask just saved: what the warning says is no longer true.
  const chosen = items.map((item) => `${item.id}:${item.revision}`).join(' ');
  useEffect(() => setWarning(null), [chosen]);

  const shareRef = useRef(share);
  shareRef.current = share;
  useEffect(() => {
    if (!listening) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isShareKey(event)) return;
      event.preventDefault();
      if (!event.repeat) void shareRef.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [listening]);

  return {
    share,
    warning,
    shareAnyway: () => (warning ? open(warning.ids) : Promise.resolve()),
    cancel: () => setWarning(null),
  };
}
