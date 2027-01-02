import { keepWebviewFromPrinting } from '../studio/print/key';
import { getCurrentWindow } from '@tauri-apps/api/window';

import { language } from '../i18n/language';

const params = new URLSearchParams(window.location.search);
const id = params.get('id') ?? '';
const v = params.get('v') ?? '1';

const img = document.getElementById('pin-img') as HTMLImageElement | null;
const stage = document.getElementById('pin-stage');
const closeBtn = document.getElementById('pin-close');
const opacityEl = document.getElementById('pin-opacity');

// `pin.html` is written in French.
if (language() === 'en') {
  document.title = 'Cliché · Pinned';
  if (img) img.alt = 'Pinned capture';
  closeBtn?.setAttribute('aria-label', 'Close');
}

const CLICHE_ORIGIN =
  typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent)
    ? 'http://cliche.localhost'
    : 'cliche://localhost';

declare global {
  interface Window {
    /** Called from Rust once the capture shown here has been saved again. */
    __clicheShowRevision?: (revision: number) => void;
  }
}

const show = (revision: string) => {
  if (img && /^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    img.src = `${CLICHE_ORIGIN}/pin/${id}.png?v=${encodeURIComponent(revision)}`;
  }
};

show(v);
window.__clicheShowRevision = (revision) => show(String(revision));

let opacity = 1;
const applyOpacity = (next: number) => {
  opacity = Math.max(0.25, Math.min(1, Math.round(next * 20) / 20));
  if (img) img.style.opacity = String(opacity);
  if (opacityEl) opacityEl.textContent = `${Math.round(opacity * 100)}%`;
};

const closePin = () => {
  void getCurrentWindow()
    .close()
    .catch((error: unknown) => {
      console.error('[cliche] pin: close failed', error);
    });
};

closeBtn?.addEventListener('click', (event) => {
  event.stopPropagation();
  closePin();
});

stage?.addEventListener('dblclick', () => {
  closePin();
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    closePin();
  }
});

window.addEventListener(
  'wheel',
  (event) => {
    if (event.ctrlKey) {
      event.preventDefault();
      applyOpacity(opacity + (event.deltaY < 0 ? 0.05 : -0.05));
    }
  },
  { passive: false },
);

keepWebviewFromPrinting();
