import { Square } from 'lucide-react';

import { t } from '../../i18n/translate';
import type { RecordingStatus } from '../api';

interface RecordingBannerProps {
  readonly recording: RecordingStatus;
  readonly stopping: boolean;
  readonly onStop: () => void;
}

/** What Cliché shows of a recording that runs while its own window is on screen. */
export default function RecordingBanner({ recording, stopping, onStop }: RecordingBannerProps) {
  const { video, maxSeconds: max } = recording;
  const seconds = (recording.elapsedMs / 1000).toFixed(1);
  const stop = video ? t('Arrêter & Copier la vidéo') : t('Arrêter & Copier GIF');
  const ending = video ? t('Finition de la vidéo…') : t('Encodage du GIF…');
  return (
    <div className="s-rec-banner" role="status" aria-live="polite">
      <div className="s-rec-banner__left">
        <span className="s-rec-dot" aria-hidden="true" />
        <div className="s-rec-banner__text">
          <span className="s-rec-banner__title">
            {video
              ? t('ENREGISTREMENT VIDÉO EN COURS · {seconds} s / {max} s', { seconds, max })
              : t('ENREGISTREMENT GIF EN COURS · {seconds} s / {max} s · {frames} images', {
                  seconds,
                  max,
                  frames: recording.frameCount,
                })}
          </span>
          <span className="s-rec-banner__sub">
            {video
              ? t('Montrez ce que vous voulez filmer, puis arrêtez ici ou avec le raccourci (arrêt auto à {max} s).', { max })
              : t('Effectuez vos actions sur le moniteur cible, puis cliquez sur « Arrêter & Copier GIF » (arrêt auto à {max} s).', { max })}
          </span>
        </div>
      </div>
      <button
        type="button"
        className="s-btn-compact s-btn-compact--danger"
        disabled={stopping}
        onClick={onStop}
      >
        <Square size={13} strokeWidth={2.2} aria-hidden="true" />
        <span>{stopping ? ending : stop}</span>
      </button>
      <div className="s-rec-progress" aria-hidden="true">
        <div
          className="s-rec-progress__fill"
          style={{ width: `${Math.min(100, (recording.elapsedMs / (max * 1000)) * 100)}%` }}
        />
      </div>
    </div>
  );
}
