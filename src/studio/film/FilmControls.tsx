import { Crop, Square, Video } from 'lucide-react';

import { t } from '../../i18n/translate';
import { ON_WINDOWS, type RecordingStatus, type VideoQuality } from '../api';
import { VIDEO_QUALITIES } from './video-quality';

/** What « Enregistrer » makes: a video of this quality, or a GIF. */
export interface FilmChoice {
  readonly video: boolean;
  readonly quality: VideoQuality;
}

interface FilmControlsProps {
  readonly choice: FilmChoice;
  readonly onChoose: (choice: FilmChoice) => void;
  readonly recording: RecordingStatus | null;
  readonly stopping: boolean;
  readonly disabled: boolean;
  readonly onToggle: () => void;
  readonly onZone: () => void;
}

/** The recording part of the capture bar. */
export default function FilmControls({
  choice,
  onChoose,
  recording,
  stopping,
  disabled,
  onToggle,
  onZone,
}: FilmControlsProps) {
  if (recording?.active) {
    const seconds = (recording.elapsedMs / 1000).toFixed(1);
    const stop = recording.video
      ? t('Arrêter la vidéo ({seconds} s)', { seconds })
      : t('Arrêter GIF ({seconds} s · {frames} img)', { seconds, frames: recording.frameCount });
    return (
      <div className="s-batch-bar__group">
        <button
          type="button"
          className="s-btn-compact s-btn-compact--danger"
          disabled={stopping}
          onClick={onToggle}
        >
          <Square size={13} strokeWidth={2.2} aria-hidden="true" />
          <span>
            {!stopping ? stop : recording.video ? t('Finition de la vidéo…') : t('Encodage GIF…')}
          </span>
        </button>
      </div>
    );
  }

  const { video } = choice;
  return (
    <>
      <div className="s-batch-bar__group">
        {ON_WINDOWS && (
          <div className="s-segmented" role="group" aria-label={t('Format du film')}>
            <button
              type="button"
              className="s-segmented__btn"
              aria-pressed={!video}
              title={t('Animation courte (15 s au maximum), lue partout')}
              onClick={() => onChoose({ ...choice, video: false })}
            >
              GIF
            </button>
            <button
              type="button"
              className="s-segmented__btn"
              aria-pressed={video}
              title={t('Vidéo nette (60 s au maximum), à transformer en images pour les IA')}
              onClick={() => onChoose({ ...choice, video: true })}
            >
              {t('Vidéo')}
            </button>
          </div>
        )}
        <button
          type="button"
          className="s-btn-compact"
          disabled={disabled}
          title={
            video
              ? t('Filme tout l’écran cible, sur cet ordinateur seulement. Cliché se range dans la barre des tâches : rouvrez-le pour arrêter')
              : t('Enregistre le moniteur cible en GIF animé 100 % local (8 img/s, max 15 s) prêt à coller en Ctrl+V')
          }
          onClick={onToggle}
        >
          <Video size={15} strokeWidth={2} aria-hidden="true" />
          <span>{video ? t('Enregistrer vidéo') : t('Enregistrer GIF')}</span>
        </button>
        <button
          type="button"
          className="s-btn-compact"
          disabled={disabled}
          title={t('Tracez la zone à filmer, ou reprenez la dernière, puis Entrée. Si Cliché est devant la zone, il se range dans la barre des tâches : rouvrez-le pour arrêter')}
          onClick={onZone}
        >
          <Crop size={14} strokeWidth={2} aria-hidden="true" />
          <span>{video ? t('Vidéo d’une zone') : t('GIF d’une zone')}</span>
        </button>
      </div>

      {video && (
        <div className="s-batch-bar__options">
          <div className="s-segmented" role="group" aria-label={t('Qualité de la vidéo')}>
            <span className="s-segmented__label">{t('Qualité')}</span>
            {VIDEO_QUALITIES.map(({ id, label, hint }) => (
              <button
                key={id}
                type="button"
                className="s-segmented__btn"
                aria-pressed={choice.quality === id}
                title={hint}
                onClick={() => onChoose({ ...choice, quality: id })}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="s-batch-bar__note">
            {t('Sans son, 60 s au maximum.')}{' '}
            <strong>{t('Rien n’est masqué dans une vidéo, même par Auto-secrets :')}</strong>{' '}
            {t('fermez ce qui est privé avant de filmer.')}
          </p>
        </div>
      )}
    </>
  );
}
