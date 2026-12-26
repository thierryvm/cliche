import { describe, expect, it } from 'vitest';

import filmBadge from '../../src-tauri/src/film_badge.rs?raw';
import { filmWords, type FilmState } from './words';

const STATES: readonly FilmState[] = ['filming', 'encoding', 'copied', 'ready', 'failed'];

describe('the window beside a filmed zone', () => {
  it('knows every state Rust sends', () => {
    const sent = [...filmBadge.matchAll(/Self::\w+[^=\n]*=> (?:format!\()?"'(\w+)'/g)].map(
      (match) => match[1],
    );
    expect(sent.sort()).toEqual([...STATES].sort());
  });

  it('counts the seconds against the limit', () => {
    expect(filmWords('filming', 3, 15)).toBe('Cliché filme · 3 s / 15 s');
  });

  it('says where the GIF is when the clipboard refused it', () => {
    expect(filmWords('ready')).not.toContain('Ctrl+V');
    expect(filmWords('ready')).toContain('bac');
  });
});
