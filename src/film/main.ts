import { invoke } from '@tauri-apps/api/core';

import { filmWords, pauseLabel, stopLabel, type FilmState } from './words';

declare global {
  interface Window {
    /** Called from Rust, several times a second while the zone is filmed. */
    __clicheFilm?: (state: FilmState, seconds?: number, max?: number, video?: boolean) => void;
  }
}

const dot = document.getElementById('dot');
const text = document.getElementById('text');
const stop = document.getElementById('stop');
const pause = document.getElementById('pause');
let held = false;

const show = (state: FilmState, seconds?: number, max?: number, video?: boolean) => {
  const words = filmWords(state, seconds, max, video);
  // Written only when it changes: a screen reader says it again each time.
  if (text && text.textContent !== words) text.textContent = words;
  held = state === 'paused';
  const running = held || state === 'filming';
  if (dot) {
    dot.hidden = !running;
    dot.classList.toggle('held', held);
  }
  if (stop) stop.hidden = !running;
  if (pause) {
    // A GIF has no pause.
    pause.hidden = !running || video !== true;
    const label = pauseLabel(held);
    if (pause.textContent !== label) pause.textContent = label;
  }
};

const send = (command: string, args?: Record<string, boolean>) => {
  invoke(command, args).catch((error: unknown) => {
    console.error(`[cliche] film: ${command} failed`, error);
  });
};

if (stop) {
  stop.textContent = stopLabel();
  const ask = () => send('stop_film');
  // On the press: WebKitGTK often sends no `click` in a window that never takes the
  // focus. `click` stays for assistive technologies; asking twice changes nothing.
  stop.addEventListener('pointerdown', (event) => {
    if (event.button === 0) ask();
  });
  stop.addEventListener('click', ask);
}
// Videos are for Windows only, where `click` is always sent. Never both events here: the
// second one would undo the first.
pause?.addEventListener('click', () => send('pause_film', { paused: !held }));
show('filming', 0, 15);
window.__clicheFilm = show;
