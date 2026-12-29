import { FolderOpen, Images, X } from 'lucide-react';

import { t, tn } from '../../i18n/translate';
import { UI_STRINGS } from '../../strings';
import { formatBytes, type RecordingResult } from '../api';

interface FilmReadyProps {
  readonly film: RecordingResult;
  readonly busy: boolean;
  /** Turns the video into pictures. */
  readonly onSheets: () => void;
  readonly onOpenFolder: () => void;
  readonly onDismiss: () => void;
}

/** « GIF prêt » or « Vidéo prête »: what was made, and what to do with it. */
export default function FilmReady({
  film,
  busy,
  onSheets,
  onOpenFolder,
  onDismiss,
}: FilmReadyProps) {
  const seconds = Math.max(1, Math.round(film.durationMs / 1000));
  const size = film.video
    ? `${seconds} s`
    : tn(film.frames, '{n} image', '{n} images');
  return (
    <div className="s-batch-bar" role="status">
      <div className="s-batch-bar__group s-batch-bar__group--message">
        <span className="s-badge s-badge--accent">
          {film.video ? t('Vidéo prête') : t('GIF prêt')}
        </span>
        <span className="s-batch-bar__message">
          {film.filename} ({size} · {formatBytes(film.bytes)}) —{' '}
          {film.video
            ? t('regardez-la avant de l’envoyer : rien n’y est masqué. Pour une IA, préférez « Images pour IA » : Claude, par exemple, ne lit pas les vidéos.')
            : film.copiedToClipboard
              ? t('dans le bac et dans le presse-papiers : faites Ctrl+V dans GitHub, Slack, Discord ou l’Explorateur')
              : t('il est dans le bac de session')}
        </span>
      </div>
      <div className="s-batch-bar__group">
        {film.video && (
          <button
            type="button"
            className="s-btn-compact s-btn-compact--primary"
            disabled={busy}
            title={t('Garde les moments où l’écran change, datés, sur quelques images que toutes les IA lisent')}
            onClick={onSheets}
          >
            <Images size={14} strokeWidth={2} aria-hidden="true" />
            <span>{busy ? t('Préparation…') : t('Images pour IA')}</span>
          </button>
        )}
        <button type="button" className="s-btn-compact" onClick={onOpenFolder}>
          <FolderOpen size={14} strokeWidth={2} aria-hidden="true" />
          <span>{t('Ouvrir le dossier')}</span>
        </button>
        <button
          type="button"
          className="s-btn-compact s-btn-compact--icon"
          aria-label={UI_STRINGS.dismissMessage}
          onClick={onDismiss}
        >
          <X size={13} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
