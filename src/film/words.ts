import { language } from '../i18n/language';
import type { Language } from '../i18n/language';

/** What the window beside a filmed zone says. The states are those of `Say`, in Rust. */
export type FilmState = 'filming' | 'paused' | 'encoding' | 'copied' | 'ready' | 'failed';

type Words = Record<Exclude<FilmState, 'filming' | 'paused'>, string>;

// Its own few words, and not the dictionary: this window loads nothing else.
const FILMING: Record<Language, string> = { fr: 'Cliché filme', en: 'Cliché is recording' };

const PAUSED: Record<Language, string> = { fr: 'En pause', en: 'Paused' };

const GIF: Record<Language, Words> = {
  fr: {
    encoding: 'Fabrication du GIF…',
    copied: 'GIF prêt · Ctrl+V pour le coller',
    ready: 'GIF prêt · il est dans le bac de session',
    failed: 'Le GIF n’a pas pu être enregistré',
  },
  en: {
    encoding: 'Making the GIF…',
    copied: 'GIF ready · Ctrl+V to paste it',
    ready: 'GIF ready · it is in the session tray',
    failed: 'The GIF could not be saved',
  },
};

// Not « Ctrl+V »: nothing is masked in a video, it is to be watched first.
const VIDEO: Record<Language, Words> = {
  fr: {
    encoding: 'Finition de la vidéo…',
    copied: 'Vidéo prête · regardez-la avant l’envoi',
    ready: 'Vidéo prête · elle est dans le bac',
    failed: 'La vidéo n’a pas pu être enregistrée',
  },
  en: {
    encoding: 'Finishing the video…',
    copied: 'Video ready · watch it before sharing',
    ready: 'Video ready · it is in the session tray',
    failed: 'The video could not be saved',
  },
};

export function filmWords(state: FilmState, seconds = 0, max = 0, video = false): string {
  const speaking = language();
  if (state === 'filming') return `${FILMING[speaking]} · ${seconds} s / ${max} s`;
  if (state === 'paused') return `${PAUSED[speaking]} · ${seconds} s / ${max} s`;
  return (video ? VIDEO : GIF)[speaking][state];
}

export function stopLabel(): string {
  return language() === 'en' ? 'Stop' : 'Arrêter';
}

export function pauseLabel(held: boolean): string {
  if (language() === 'en') return held ? 'Resume' : 'Pause';
  return held ? 'Reprendre' : 'Pause';
}
