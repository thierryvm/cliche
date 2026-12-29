import { invoke } from '@tauri-apps/api/core';

import { filmWords, pauseLabel, stopLabel, type FilmState } from './words';

declare global {
  interface Window {
    /** Called from Rust, several times a second while the zone is filmed. */
    __clicheFilm?: (state: FilmState, seconds?: number, max?: number, video?: boolean) => void;
  }
}

const line = document.getElementById('line');
const text = document.getElementById('text');
const stop = document.getElementById('stop');
const pause = document.getElementById('pause');
let held = false;

const label = (button: HTMLElement | null, words: string) => {
  const place = button?.querySelector('span');
  if (place && place.textContent !== words) place.textContent = words;
};

const write = (words: string) => {
  // Written only when it changes: a screen reader says it again each time.
  if (!text || text.textContent === words) return;
  const [first = '', ...rest] = words.split(' · ');
  const strong = document.createElement('strong');
  strong.textContent = first;
  text.replaceChildren(strong, rest.length > 0 ? ` · ${rest.join(' · ')}` : '');
};

const show = (state: FilmState, seconds?: number, max?: number, video?: boolean) => {
  write(filmWords(state, seconds, max, video));
  held = state === 'paused';
  const running = held || state === 'filming';
  document.body.dataset.state = state;
  if (line) {
    line.hidden = !running;
    line.style.setProperty('--used', String(max ? Math.min(1, (seconds ?? 0) / max) : 0));
  }
  if (stop) stop.hidden = !running;
  // A GIF has no pause.
  if (pause) pause.hidden = !running || video !== true;
  label(pause, pauseLabel(held));
};

const send = (command: string, args?: Record<string, boolean>) => {
  invoke(command, args).catch((error: unknown) => {
    console.error(`[cliche] film: ${command} failed`, error);
  });
};

if (stop) {
  label(stop, stopLabel());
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
