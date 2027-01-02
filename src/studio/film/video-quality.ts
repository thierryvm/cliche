import { t } from '../../i18n/translate';
import type { VideoQuality } from '../api';

/** The three qualities of a video. The numbers are those of `Quality`, in Rust. */
export const VIDEO_QUALITIES: readonly {
  readonly id: VideoQuality;
  readonly label: string;
  readonly hint: string;
}[] = [
  {
    id: 'light',
    label: t('Légère'),
    hint: t('Fichier plus petit : 15 images par seconde, réduit à 1 280 pixels'),
  },
  {
    id: 'sharp',
    label: t('Nette'),
    hint: t('Taille réelle de l’écran, 30 images par seconde : le texte reste lisible'),
  },
  {
    id: 'smooth',
    label: t('Fluide'),
    hint: t('Taille réelle, 60 images par seconde : pour montrer un mouvement'),
  },
];
