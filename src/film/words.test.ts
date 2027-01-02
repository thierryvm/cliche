import { describe, expect, it } from 'vitest';

import filmBadge from '../../src-tauri/src/film_badge.rs?raw';
import { filmWords, pauseLabel, type FilmState } from './words';

const STATES: readonly FilmState[] = ['filming', 'paused', 'encoding', 'copied', 'ready', 'failed'];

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

  it('says that a held video films nothing', () => {
    expect(filmWords('paused', 12, 60, true)).toBe('En pause · 12 s / 60 s');
    expect([pauseLabel(false), pauseLabel(true)]).toEqual(['Pause', 'Reprendre']);
  });

  it('asks to watch a video before it is sent', () => {
    expect(filmWords('filming', 3, 60, true)).toBe('Cliché filme · 3 s / 60 s');
    expect(filmWords('copied', 0, 0, true)).toContain('regardez-la avant');
    expect(filmWords('copied', 0, 0, true)).not.toContain('GIF');
  });
});
