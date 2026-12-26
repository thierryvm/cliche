/**
 * The one door every sentence of the main window goes through.
 *
 * The French sentence is the key: the code stays readable, and a sentence without its
 * English counterpart does not compile. `|` separates a sentence from a note that tells
 * two meanings apart (`Annuler|undo`); the note is never shown.
 */

import { ENGLISH } from './english';
import { language } from './language';

export type Phrase = keyof typeof ENGLISH;
export type Values = Readonly<Record<string, string | number>>;

export function fill(sentence: string, values: Values): string {
  return sentence.replace(/\{(\w+)\}/g, (hole, name: string) => {
    const value = values[name];
    return value === undefined ? hole : String(value);
  });
}

export function t(phrase: Phrase, values?: Values): string {
  const sentence = language() === 'en' ? ENGLISH[phrase] : (phrase.split('|')[0] ?? phrase);
  return values ? fill(sentence, values) : sentence;
}

/** Zero is singular in French and plural in English. */
export function isPlural(count: number): boolean {
  return language() === 'en' ? count !== 1 : count > 1;
}

/** Picks between two whole sentences. `{n}` is the count. */
export function tn(count: number, one: Phrase, many: Phrase, values?: Values): string {
  return t(isPlural(count) ? many : one, { ...values, n: count });
}
