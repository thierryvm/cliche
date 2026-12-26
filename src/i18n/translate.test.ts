import { afterEach, describe, expect, it } from 'vitest';

import frenchSource from '../strings.ts?raw';
import { UI_STRINGS } from '../strings';
import { ENGLISH } from './english';
import { keyCap } from './keycaps';
import { setLanguage } from './language';
import { fill, t, tn } from './translate';

const holes = (sentence: string) => (sentence.match(/\{\w+\}/g) ?? []).sort();

afterEach(() => setLanguage('fr'));

describe('the English dictionary', () => {
  it('fills the same holes as the French sentence', () => {
    for (const [french, english] of Object.entries(ENGLISH)) {
      expect(holes(english), french).toEqual(holes(french));
    }
  });

  it('holds no French quotation mark, accent or space before a colon', () => {
    for (const english of Object.values(ENGLISH)) {
      expect(english.replaceAll('Cliché', '')).not.toMatch(/[«»àâçèêëîïôùûœ]| [:;?!]/);
    }
  });
});

describe('t', () => {
  it('gives the French sentence back, without its note', () => {
    expect(t('Annuler')).toBe('Annuler');
    expect(t('Annuler|undo')).toBe('Annuler');
  });

  it('tells apart two meanings of one French word', () => {
    setLanguage('en');
    expect(t('Annuler')).toBe('Cancel');
    expect(t('Annuler|undo')).toBe('Undo');
  });

  it('leaves a hole nobody filled visible, and never reads a value as a hole', () => {
    expect(fill('{a} {b}', { a: '{b}' })).toBe('{b} {b}');
  });
});

describe('tn', () => {
  const many = (n: number) => tn(n, '{n} cochée', '{n} cochées');
  const frames = (n: number) => tn(n, '{n} image', '{n} images');

  it('counts zero as one in French, and as many in English', () => {
    expect([0, 1, 2].map(many)).toEqual(['0 cochée', '1 cochée', '2 cochées']);
    setLanguage('en');
    expect([0, 1, 2].map(frames)).toEqual(['0 frames', '1 frame', '2 frames']);
  });
});

describe('the catalogue and the keys', () => {
  it('follow a change of language without being loaded again', () => {
    expect([UI_STRINGS.settingsTitle, keyCap('Maj')]).toEqual(['Réglages', 'Maj']);
    setLanguage('en');
    expect([UI_STRINGS.settingsTitle, keyCap('Maj'), keyCap('Ctrl')]).toEqual([
      'Settings',
      'Shift',
      'Ctrl',
    ]);
    expect(frenchSource).toContain("settingsTitle: 'Réglages'");
  });
});
