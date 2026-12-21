import { describe, expect, it } from 'vitest';

import { describeBatchCta } from './batch-cta';

describe('describeBatchCta', () => {
  it('stays visible and explains the workflow when the tray is empty', () => {
    const empty = describeBatchCta(0, 0);
    expect(empty.disabled).toBe(true);
    expect(empty.count).toBe(0);
    expect(empty.label).toBe('Copier le lot · Ctrl+V IA');
    expect(empty.sublabel).toContain('Ctrl+V');
  });

  it('targets the entire tray when no subset is checked', () => {
    const all = describeBatchCta(4, 0);
    expect(all.disabled).toBe(false);
    expect(all.count).toBe(4);
    expect(all.label).toBe('Copier le lot (4) · Ctrl+V IA');
    expect(all.sublabel).toContain('4 vues du bac');
  });

  it('targets only checked items when a subset is selected', () => {
    const subset = describeBatchCta(5, 2);
    expect(subset.disabled).toBe(false);
    expect(subset.count).toBe(2);
    expect(subset.label).toBe('Copier le lot (2) · Ctrl+V IA');
    expect(subset.sublabel).toContain('2 vues cochées');
  });
});
