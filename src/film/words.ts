import { language } from '../i18n/language';
import type { Language } from '../i18n/language';

/** What the window beside a filmed zone says. The states are those of `Say`, in Rust. */
export type FilmState = 'filming' | 'encoding' | 'copied' | 'ready' | 'failed';

// Its own few words, and not the dictionary: this window loads nothing else.
const WORDS = {
  fr: {
    filming: 'Cliché filme',
    encoding: 'Fabrication du GIF…',
    copied: 'GIF prêt · Ctrl+V pour le coller',
    ready: 'GIF prêt · il est dans le bac de session',
    failed: 'Le GIF n’a pas pu être enregistré',
  },
  en: {
    filming: 'Cliché is recording',
    encoding: 'Making the GIF…',
    copied: 'GIF ready · Ctrl+V to paste it',
    ready: 'GIF ready · it is in the session tray',
    failed: 'The GIF could not be saved',
  },
} as const satisfies Record<Language, Record<FilmState, string>>;

export function filmWords(state: FilmState, seconds = 0, max = 0): string {
  const words = WORDS[language()][state];
  return state === 'filming' ? `${words} · ${seconds} s / ${max} s` : words;
}

export function stopLabel(): string {
  return language() === 'en' ? 'Stop' : 'Arrêter';
}
