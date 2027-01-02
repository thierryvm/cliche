import { Copy, Images } from 'lucide-react';

import { t } from '../../i18n/translate';

interface FilmActionsProps {
  readonly video: boolean;
  readonly busy: boolean;
  readonly onSheets: () => void;
  readonly onCopy: () => void;
}

/** What the card of a GIF or of a video offers in place of « Annoter ». */
export default function FilmActions({ video, busy, onSheets, onCopy }: FilmActionsProps) {
  if (!video) {
    return (
      <button
        type="button"
        className="s-card__action s-card__action--grow"
        title={t('Copier le GIF animé, prêt pour un Ctrl+V')}
        onClick={onCopy}
      >
        <Copy size={14} strokeWidth={2} aria-hidden="true" />
        <span>{t('Copier le GIF')}</span>
      </button>
    );
  }
  return (
    <>
      <button
        type="button"
        className="s-card__action s-card__action--grow"
        title={t('Garde les moments où l’écran change, datés, sur quelques images que toutes les IA lisent')}
        disabled={busy}
        onClick={onSheets}
      >
        <Images size={14} strokeWidth={2} aria-hidden="true" />
        <span>{busy ? t('Préparation…') : t('Images pour IA')}</span>
      </button>
      <button
        type="button"
        className="s-card__action"
        title={t('Copier la vidéo elle-même, sans rien masquer')}
        aria-label={t('Copier la vidéo')}
        onClick={onCopy}
      >
        <Copy size={14} strokeWidth={2} aria-hidden="true" />
      </button>
    </>
  );
}
