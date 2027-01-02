import { Pause, Play, Square } from 'lucide-react';

import { t } from '../../i18n/translate';
import type { RecordingStatus } from '../api';

interface RecordingBannerProps {
  readonly recording: RecordingStatus;
  readonly stopping: boolean;
  /** Holds a video, or lets it go on. */
  readonly onPause: (paused: boolean) => void;
  readonly onStop: () => void;
}

/** What Cliché shows of a recording that runs while its own window is on screen. */
export default function RecordingBanner({
  recording,
  stopping,
  onPause,
  onStop,
}: RecordingBannerProps) {
  const { video, paused, maxSeconds: max } = recording;
  const seconds = (recording.elapsedMs / 1000).toFixed(1);
  const stop = video ? t('Arrêter & Copier la vidéo') : t('Arrêter & Copier GIF');
  const ending = video ? t('Finition de la vidéo…') : t('Encodage du GIF…');
  const frames = recording.frameCount;
  let title = t('ENREGISTREMENT GIF EN COURS · {seconds} s / {max} s · {frames} images', { seconds, max, frames });
  let advice = t('Effectuez vos actions sur le moniteur cible, puis cliquez sur « Arrêter & Copier GIF » (arrêt auto à {max} s).', { max });
  if (video) {
    title = t('ENREGISTREMENT VIDÉO EN COURS · {seconds} s / {max} s', { seconds, max });
    advice = t('Montrez ce que vous voulez filmer, puis arrêtez ici ou avec le raccourci (arrêt auto à {max} s).', { max });
  }
  if (paused) {
    title = t('VIDÉO EN PAUSE · {seconds} s / {max} s', { seconds, max });
    advice = t('Rien n’est enregistré pendant la pause, et le temps est arrêté.');
  }
  return (
    <div className="s-rec-banner" role="status" aria-live="polite">
      <div className="s-rec-banner__left">
        {!paused && <span className="s-rec-dot" aria-hidden="true" />}
        <div className="s-rec-banner__text">
          <span className="s-rec-banner__title">
            {title}
          </span>
          <span className="s-rec-banner__sub">
            {advice}
          </span>
        </div>
      </div>
      <div className="s-batch-bar__group">
        {video && (
          <button
            type="button"
            className="s-btn-compact"
            disabled={stopping}
            onClick={() => onPause(!paused)}
          >
            {paused ? (
              <Play size={13} strokeWidth={2.2} aria-hidden="true" />
            ) : (
              <Pause size={13} strokeWidth={2.2} aria-hidden="true" />
            )}
            <span>{paused ? t('Reprendre') : t('Pause')}</span>
          </button>
        )}
        <button
          type="button"
          className="s-btn-compact s-btn-compact--danger"
          disabled={stopping}
          onClick={onStop}
        >
          <Square size={13} strokeWidth={2.2} aria-hidden="true" />
          <span>{stopping ? ending : stop}</span>
        </button>
      </div>
      <div className="s-rec-progress" aria-hidden="true">
        <div
          className="s-rec-progress__fill"
          style={{ width: `${Math.min(100, (recording.elapsedMs / (max * 1000)) * 100)}%` }}
        />
      </div>
    </div>
  );
}
