import { invoke } from '@tauri-apps/api/core';

import { filmWords, stopLabel, type FilmState } from './words';

declare global {
  interface Window {
    /** Called from Rust, several times a second while the zone is filmed. */
    __clicheFilm?: (state: FilmState, seconds?: number, max?: number, video?: boolean) => void;
  }
}

const dot = document.getElementById('dot');
const text = document.getElementById('text');
const stop = document.getElementById('stop');

const show = (state: FilmState, seconds?: number, max?: number, video?: boolean) => {
  const words = filmWords(state, seconds, max, video);
  // Written only when it changes: a screen reader says it again each time.
  if (text && text.textContent !== words) text.textContent = words;
  if (dot) dot.hidden = state !== 'filming';
  if (stop) stop.hidden = state !== 'filming';
};

if (stop) {
  stop.textContent = stopLabel();
  const ask = () => {
    invoke('stop_film').catch((error: unknown) => {
      console.error('[cliche] film: could not stop the recording', error);
    });
  };
  // On the press: WebKitGTK often sends no `click` in a window that never takes the
  // focus. `click` stays for assistive technologies; asking twice changes nothing.
  stop.addEventListener('pointerdown', (event) => {
    if (event.button === 0) ask();
  });
  stop.addEventListener('click', ask);
}
show('filming', 0, 15);
window.__clicheFilm = show;
