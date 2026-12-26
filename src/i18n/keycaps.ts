/**
 * What is written on the keys, for an English keyboard.
 *
 * Rust and the catalogue name keys the French way (« Maj », « Échap »); only the drawing
 * changes. A cap missing here is the same in both languages.
 */

import { language } from './language';

const ENGLISH_CAPS: Readonly<Record<string, string>> = {
  Maj: 'Shift',
  Échap: 'Esc',
  Entrée: 'Enter',
  Espace: 'Space',
  Suppr: 'Del',
  Molette: 'Wheel',
  Inser: 'Insert',
  'Imp. écran': 'Print Screen',
  'Arrêt déf.': 'Scroll Lock',
};

export function keyCap(french: string): string {
  return language() === 'en' ? (ENGLISH_CAPS[french] ?? french) : french;
}
