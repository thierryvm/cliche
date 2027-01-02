import { useCallback, useEffect, useState } from 'react';

import { dismissGitHubEdition, findGitHubEdition, importGitHubEdition, uninstallGitHubEdition } from './api';
import { gitHubStep } from './github-edition';
import type { GitHubStep } from './github-edition';
import { leaveThrough } from './leave-guard';

export interface GitHubEditionOffer {
  readonly step: GitHubStep;
  readonly dismissed: boolean;
  readonly busy: boolean;
  readonly error: string | null;
  readonly takeOver: () => void;
  readonly uninstall: () => void;
  readonly dismiss: () => void;
}

function spoken(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Looks for the GitHub edition at the start, and each time the window comes back to the front. */
export function useGitHubEdition(): GitHubEditionOffer {
  const [step, setStep] = useState<GitHubStep>('none');
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const look = () => {
      findGitHubEdition().then(
        (found) => {
          if (cancelled) return;
          setStep(gitHubStep(found));
          setDismissed(found.dismissed);
        },
        () => {
          /* Plain browser tab outside Tauri. */
        },
      );
    };
    look();
    // Its uninstaller has a window of its own: coming back from it, the offer has to go.
    window.addEventListener('focus', look);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', look);
    };
  }, []);

  const takeOver = useCallback(() => {
    leaveThrough(() => {
      setBusy(true);
      setError(null);
      importGitHubEdition().then(
        () => window.location.reload(),
        (reason: unknown) => {
          setBusy(false);
          setError(spoken(reason));
        },
      );
    });
  }, []);

  const uninstall = useCallback(() => {
    setError(null);
    uninstallGitHubEdition().catch((reason: unknown) => setError(spoken(reason)));
  }, []);

  const dismiss = useCallback(() => {
    setDismissed(true);
    dismissGitHubEdition().catch((reason: unknown) => {
      console.error('[cliche] github edition: could not record the answer', reason);
    });
  }, []);

  return { step, dismissed, busy, error, takeOver, uninstall, dismiss };
}
