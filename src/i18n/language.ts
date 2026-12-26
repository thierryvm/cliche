/**
 * The language the interface speaks, known before any other module is read.
 *
 * Rust holds the preference. The veil, the pins and the filming window learn it from
 * the address Rust opens them with; the main window asks for it in `src/main.tsx`.
 * No dictionary here: the veil imports this file and has to stay light.
 */

export type Language = 'fr' | 'en';

/** What the settings offer: a language, or the one of the system. */
export type LanguagePreference = 'system' | Language;

export function isLanguage(value: unknown): value is Language {
  return value === 'fr' || value === 'en';
}

function fromAddress(): Language {
  if (typeof window === 'undefined') return 'fr';
  const asked = new URLSearchParams(window.location.search).get('lang');
  return isLanguage(asked) ? asked : 'fr';
}

let current: Language = 'fr';

export function language(): Language {
  return current;
}

export function setLanguage(next: Language): void {
  current = next;
  // A screen reader picks its voice from this attribute.
  if (typeof document !== 'undefined') document.documentElement.lang = next;
}

setLanguage(fromAddress());
