/**
 * The sharing guide, held against the interface it quotes.
 *
 * The guide is prose, and prose goes stale in silence: rename « Tout vider »
 * and nothing breaks except the sentence that told somebody what it deletes.
 * So every label the guide puts between French quotes is looked up in the
 * source that draws it.
 */

import { describe, expect, it } from 'vitest';

import filmActions from './studio/film/FilmActions.tsx?raw';
import launcher from './Launcher.tsx?raw';
import editorDock from './studio/editor/EditorDock.tsx?raw';
import topBar from './studio/editor/EditorTopBar.tsx?raw';
import editorConstants from './studio/editor/constants.tsx?raw';
import editorOcr from './studio/editor/useEditorOcr.ts?raw';
import {
  SAFE_MASK,
  SHARING_GUIDE_LEAK,
  SHARING_GUIDE_WARNING,
  SHARING_TIPS,
  TOOL_CHOICES,
  matchingSharingTips,
  matchingToolChoices,
  typeset,
} from './sharing-guide';

/** Where each quoted label is drawn. The global shortcut's label is Rust's. */
const DRAWN_BY: Readonly<Record<string, string>> = {
  'Noir plein': editorConstants,
  'Flou doux': editorConstants,
  'OCR Texte': editorDock,
  Masquer: editorConstants,
  Déplacer: editorConstants,
  Teinté: editorConstants,
  'Aucun secret détecté': editorOcr,
  'Enregistrer & Copier': topBar,
  Épingler: topBar,
  Imprimer: topBar,
  Partager: launcher,
  Dupliquer: topBar,
  'Copier le lot': launcher,
  'Tout vider': launcher,
  'Images pour IA': filmActions,
};

function quotedLabels(text: string): readonly string[] {
  return Array.from(text.matchAll(/« ([^»]+) »/g), (match) => match[1] ?? '');
}

const everyChoice = TOOL_CHOICES.flatMap((group) => group.choices);
const everyText = [
  ...SHARING_TIPS.flatMap((tip) => [tip.title, tip.body, tip.action]),
  ...TOOL_CHOICES.map((group) => group.hint),
  ...everyChoice.map((choice) => choice.note),
];

describe('the sharing guide', () => {
  it('quotes only labels the interface really draws', () => {
    const labels = new Set(everyText.flatMap(quotedLabels));
    expect(labels.size).toBeGreaterThan(5);

    for (const label of labels) {
      expect(Object.keys(DRAWN_BY), `« ${label} » is not accounted for`).toContain(label);
      expect(DRAWN_BY[label], `« ${label} » is no longer drawn where the guide says`).toContain(
        label,
      );
    }
  });

  it('names only tools the editor really offers', () => {
    for (const tool of everyChoice.flatMap((choice) => choice.tools)) {
      const drawn = editorConstants.includes(`label: t('${tool}')`) || editorDock.includes(`'${tool}'`);
      expect(drawn, `« ${tool} » is not a tool of the editor`).toBe(true);
    }
  });

  it('sends a secret to « Noir plein » and never to a blur', () => {
    const secret = everyChoice.find((choice) => choice.need.includes('mot de passe'));
    expect(secret?.tools).toEqual([SAFE_MASK]);

    const blur = everyChoice.find((choice) => choice.tools.includes('Flou doux'));
    expect(blur?.tools).toContain('Mosaïque');
    expect(blur?.note).toContain('Jamais pour un secret');
  });

  it('never presents Auto-secrets as a guarantee', () => {
    expect(SHARING_GUIDE_WARNING).toContain('pas une garantie');
    expect(everyText.join(' ')).not.toMatch(/100 % (sûr|fiable)|tous vos secrets/i);
  });

  it('says to change a leaked secret before deleting the image', () => {
    expect(SHARING_GUIDE_LEAK.indexOf('Changez')).toBeGreaterThan(-1);
    expect(SHARING_GUIDE_LEAK.indexOf('Changez')).toBeLessThan(
      SHARING_GUIDE_LEAK.indexOf('Supprimer'),
    );
  });
});

describe('searching the guide', () => {
  it('returns every card when nobody is searching', () => {
    expect(matchingSharingTips('')).toEqual(SHARING_TIPS);
    expect(new Set(SHARING_TIPS.map((tip) => tip.id)).size).toBe(SHARING_TIPS.length);
  });

  it.each([
    ['onedrive', 'plain-files'],
    ['mot de passe', 'auto-secrets-limits'],
    ['mot de passe', 'solid-mask'],
    ['corbeille', 'plain-files'],
    ['mosaïque', 'solid-mask'],
    ['imprimante', 'printing'],
    ['windows + v', 'clipboard-history'],
    ['notification', 'videos-show-all'],
  ])('finds the right card for « %s »', (query, id) => {
    expect(matchingSharingTips(query).map((tip) => tip.id)).toContain(id);
  });

  it('finds the tool from the need, and drops the group left empty', () => {
    const groups = matchingToolChoices('iban');
    expect(groups.map((group) => group.id)).toEqual(['hide']);
    expect(groups[0]?.choices.flatMap((choice) => choice.tools)).toEqual([SAFE_MASK]);
    expect(matchingToolChoices('')).toEqual(TOOL_CHOICES);
  });

  it('returns nothing rather than everything for an unknown word', () => {
    expect(matchingToolChoices('zzzz')).toEqual([]);
    expect(matchingSharingTips('zzzz')).toEqual([]);
  });
});

describe('the typography of the guide', () => {
  it('never lets a line break inside quotes or before double punctuation', () => {
    expect(typeset('Après « Noir plein » : relisez !')).toBe(
      'Après «\u00A0Noir plein\u00A0»\u00A0: relisez\u00A0!',
    );
  });
});
