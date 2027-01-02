/** Shown instead of the share window when something should be looked at first. */

import { AlertTriangle } from 'lucide-react';

import { t, tn } from '../../i18n/translate';
import type { TrayItem } from '../api';
import type { ShareCheck } from './check';

interface ShareWarningProps {
  readonly check: ShareCheck;
  readonly onReview: (item: TrayItem) => void;
  readonly onShareAnyway: () => void;
  readonly onCancel: () => void;
}

export default function ShareWarning({ check, onReview, onShareAnyway, onCancel }: ShareWarningProps) {
  const first = check.found[0];
  const kinds = [...new Set(check.found.flatMap((one) => one.kinds))].join(', ');
  return (
    <div
      className="c-note c-note--warning s-note-with-action"
      role="alertdialog"
      aria-label={t('À vérifier avant de partager')}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel();
      }}
    >
      <div className="s-note-with-action__text">
        <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
        <span>
          {first && (
            <>
              <strong>
                {tn(
                  check.found.length,
                  'Un secret semble lisible sur {n} capture.',
                  'Des secrets semblent lisibles sur {n} captures.',
                )}
              </strong>{' '}
              {t('Repéré : {kinds}.', { kinds })}{' '}
            </>
          )}
          {check.unread > 0 && (
            <>
              {tn(
                check.unread,
                '{n} capture n’a pas pu être relue (un GIF ou une vidéo ne se relit pas) : regardez-la vous-même.',
                '{n} captures n’ont pas pu être relues (un GIF ou une vidéo ne se relit pas) : regardez-les vous-même.',
              )}{' '}
            </>
          )}
          {t('Rien n’est encore parti.')}
        </span>
      </div>
      <div className="s-batch-bar__group">
        {first && (
          <button
            type="button"
            className="s-btn-compact s-btn-compact--primary"
            autoFocus
            onClick={() => onReview(first.item)}
          >
            {t('Masquer d’abord')}
          </button>
        )}
        <button type="button" className="s-btn-compact" onClick={onShareAnyway}>
          {t('Partager quand même')}
        </button>
        <button type="button" className="s-btn-compact" autoFocus={!first} onClick={onCancel}>
          {t('Annuler')}
        </button>
      </div>
    </div>
  );
}
