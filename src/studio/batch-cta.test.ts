import { describe, expect, it } from 'vitest';

import {
  describeBatchCta,
  describeTrayCardState,
  markCopiedIds,
  pruneIds,
} from './batch-cta';

describe('describeBatchCta', () => {
  it('stays visible and explains the workflow when the tray is empty', () => {
    const empty = describeBatchCta(0, 0);
    expect(empty.disabled).toBe(true);
    expect(empty.count).toBe(0);
    expect(empty.label).toBe('Copier le lot · Ctrl+V IA');
    expect(empty.sublabel).toContain('Ctrl+V');
  });

  it('targets the entire tray when no subset is checked and explains 1-click selection', () => {
    const all = describeBatchCta(4, 0);
    expect(all.disabled).toBe(false);
    expect(all.count).toBe(4);
    expect(all.label).toBe('Copier le lot (4) · Ctrl+V IA');
    expect(all.sublabel).toContain('Toutes les 4 vues');
    expect(all.sublabel).toContain('clique sur une miniature');

    const single = describeBatchCta(1, 0);
    expect(single.label).toBe('Copier le lot (1) · Ctrl+V IA');
    expect(single.sublabel).toContain('1 vue du bac');
  });

  it('targets only checked items when a subset is selected', () => {
    const subset = describeBatchCta(5, 2);
    expect(subset.disabled).toBe(false);
    expect(subset.count).toBe(2);
    expect(subset.label).toBe('Copier le lot (2) · Ctrl+V IA');
    expect(subset.sublabel).toContain('2 vues cochées sur 5');
  });
});

describe('describeTrayCardState', () => {
  it('shows explicit Sélectionner label and never dims when no selection is active', () => {
    const state = describeTrayCardState({
      isSelected: false,
      selectionOrder: 0,
      hasActiveSelection: false,
      isCopied: false,
    });
    expect(state).toEqual({
      pillLabel: 'Sélectionner',
      isDimmed: false,
      isCopied: false,
    });
  });

  it('highlights selected cards with their batch order and dims unselected siblings', () => {
    const picked = describeTrayCardState({
      isSelected: true,
      selectionOrder: 2,
      hasActiveSelection: true,
      isCopied: true,
    });
    expect(picked).toEqual({
      pillLabel: '#2',
      isDimmed: false,
      isCopied: true,
    });

    const excluded = describeTrayCardState({
      isSelected: false,
      selectionOrder: 0,
      hasActiveSelection: true,
      isCopied: false,
    });
    expect(excluded).toEqual({
      pillLabel: 'Sélectionner',
      isDimmed: true,
      isCopied: false,
    });
  });
});

describe('copied-id tracking helpers', () => {
  it('marks newly copied ids without duplicates and prunes deleted items', () => {
    const first = markCopiedIds([], ['a', 'b']);
    expect(first).toEqual(['a', 'b']);

    const second = markCopiedIds(first, ['b', 'c']);
    expect(second).toEqual(['a', 'b', 'c']);

    const pruned = pruneIds(second, new Set(['a', 'c']));
    expect(pruned).toEqual(['a', 'c']);
  });
});
