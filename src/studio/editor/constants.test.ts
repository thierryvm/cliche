import { describe, expect, it } from 'vitest';

import {
  TOOLS,
  createInitialDraft,
  isDraftWorthKeeping,
  resolveToolShortcuts,
} from './constants';
import {
  AUTO_SECRETS_UNSAVED,
  AUTO_SECRETS_WARNING,
  formatAutoSecretsStatus,
  formatOcrStatus,
} from './useEditorOcr';

describe('editor constants and pure draft helpers', () => {
  it('lists all 16 tools with distinct kinds, default key hints, and 4 logical groups', () => {
    expect(TOOLS).toHaveLength(16);
    expect(new Set(TOOLS.map((t) => t.kind)).size).toBe(16);
    expect(new Set(TOOLS.map((t) => t.keyHint)).size).toBe(16);
    expect(new Set(TOOLS.map((t) => t.group))).toEqual(
      new Set(['select', 'draw', 'privacy', 'measure']),
    );
    expect(TOOLS.find((t) => t.kind === 'rect')?.label).toBe('Rectangle');
  });

  it('resolves user shortcut overrides without mutating defaults', () => {
    const resolved = resolveToolShortcuts(TOOLS, { arrow: 'Q', blur: 'X' });
    expect(resolved.find((t) => t.kind === 'arrow')?.keyHint).toBe('Q');
    expect(resolved.find((t) => t.kind === 'blur')?.keyHint).toBe('X');
    expect(resolved.find((t) => t.kind === 'rect')?.keyHint).toBe('R');
    expect(TOOLS.find((t) => t.kind === 'arrow')?.keyHint).toBe('A');
  });

  it('creates valid initial drafts for drawable tools and null for non-drag tools', () => {
    const arrow = createInitialDraft({
      id: 'a1',
      tool: 'arrow',
      pt: { x: 10, y: 20 },
      color: '#ef4444',
      strokeWidth: 4,
      fillMode: 'outline',
      blurMode: 'mosaic',
      magnifierZoom: 2,
    });
    expect(arrow).toEqual({
      id: 'a1',
      kind: 'arrow',
      color: '#ef4444',
      width: 4,
      x0: 10,
      y0: 20,
      x1: 10,
      y1: 20,
    });

    const rulerOnDark = createInitialDraft({
      id: 'r1',
      tool: 'ruler',
      pt: { x: 5, y: 5 },
      color: '#0f172a',
      strokeWidth: 3,
      fillMode: 'outline',
      blurMode: 'mosaic',
      magnifierZoom: 2,
    });
    expect(rulerOnDark?.color).toBe('#0ea5e9');

    const select = createInitialDraft({
      id: 's1',
      tool: 'select',
      pt: { x: 0, y: 0 },
      color: '#ef4444',
      strokeWidth: 4,
      fillMode: 'outline',
      blurMode: 'mosaic',
      magnifierZoom: 2,
    });
    expect(select).toBeNull();
  });

  it('rejects tiny accidental drags and keeps meaningful drafts', () => {
    expect(
      isDraftWorthKeeping({
        id: '1',
        kind: 'arrow',
        color: '#ef4444',
        width: 4,
        x0: 10,
        y0: 10,
        x1: 12,
        y1: 12,
      }),
    ).toBe(false);
    expect(
      isDraftWorthKeeping({
        id: '2',
        kind: 'rect',
        color: '#ef4444',
        width: 4,
        x: 10,
        y: 10,
        w: 40,
        h: 25,
        fillMode: 'outline',
      }),
    ).toBe(true);
    expect(
      isDraftWorthKeeping({
        id: '3',
        kind: 'pen',
        color: '#ef4444',
        width: 4,
        points: [{ x: 1, y: 1 }],
      }),
    ).toBe(false);
  });

  it('formats Auto-secrets and OCR status banners with explicit visual verification warning', () => {
    const emptyMsg = formatAutoSecretsStatus({ boxes: [], wordsScanned: 42, engine: 'WinRT' });
    expect(emptyMsg).toContain('Aucun secret détecté');
    expect(emptyMsg).toContain(AUTO_SECRETS_WARNING);
    expect(emptyMsg).not.toContain(AUTO_SECRETS_UNSAVED);

    const hitMsg = formatAutoSecretsStatus({
      boxes: [{ x: 0, y: 0, w: 50, h: 20, kind: 'Clé API' }],
      wordsScanned: 18,
      engine: 'WinRT',
    });
    expect(hitMsg).toContain('1 secret masqué (Clé API');
    expect(hitMsg).toContain(AUTO_SECRETS_WARNING);
    expect(hitMsg).toContain(AUTO_SECRETS_UNSAVED);

    const nothing = {
      fullText: '',
      words: [],
      engine: 'WinRT',
      copiedToClipboard: false,
      wordsUnderMasks: 0,
    };
    expect(formatOcrStatus(nothing)).toContain('Aucun texte reconnu');
    expect(formatOcrStatus(nothing)).not.toContain('masques');
    expect(formatOcrStatus({ ...nothing, wordsUnderMasks: 2 })).toContain(
      '2 mots sous vos masques',
    );
  });
});
