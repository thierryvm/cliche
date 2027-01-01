/**
 * Prints captures through the system's own print dialog, which shows a preview
 * first. The images handed over are the ones to print: this module never goes
 * looking for a capture by itself, so it cannot print one without its masks.
 */

import { t } from '../../i18n/translate';
import { planPrint } from './pages';
import type { PageSlice } from './pages';

import './print.css';

let running = false;
let clearLast: () => void = () => {};

/** The page's security policy lets images come from `data:`, not from `blob:`. */
function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(t('Impression impossible : image illisible')));
    reader.readAsDataURL(blob);
  });
}

async function cut(bitmap: ImageBitmap, slice: PageSlice): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = slice.height;
  const context = canvas.getContext('2d');
  // Without it the sheet would come out blank, and nobody would be told.
  if (context === null) throw new Error(t('Encodage PNG impossible'));
  context.drawImage(bitmap, 0, -slice.y);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (blob === null) throw new Error(t('Encodage PNG impossible'));
  return blob;
}

async function buildPages(png: Uint8Array): Promise<readonly HTMLElement[]> {
  const copy = new Uint8Array(png.byteLength);
  copy.set(png);
  const whole = new Blob([copy], { type: 'image/png' });
  const bitmap = await createImageBitmap(whole).catch(() => {
    throw new Error(t('Impression impossible : image illisible'));
  });
  try {
    const { orientation, slices } = planPrint(bitmap.width, bitmap.height);
    const pages: HTMLElement[] = [];
    for (const slice of slices) {
      const image = document.createElement('img');
      image.alt = '';
      image.src = await toDataUrl(slices.length === 1 ? whole : await cut(bitmap, slice));
      await image.decode();
      const page = document.createElement('div');
      page.className =
        orientation === 'landscape' ? 's-print__page s-print__page--landscape' : 's-print__page';
      page.append(image);
      pages.push(page);
    }
    return pages;
  } finally {
    bitmap.close();
  }
}

/** Opens the print dialog on these PNG files, one capture after the other. */
export async function printPngs(readers: readonly (() => Promise<Uint8Array>)[]): Promise<void> {
  if (running || readers.length === 0) return;
  running = true;
  try {
    clearLast();
    const sheet = document.createElement('div');
    sheet.className = navigator.userAgent.includes('Chrome/')
      ? 's-print s-print--chromium'
      : 's-print';
    sheet.setAttribute('aria-hidden', 'true');
    for (const read of readers) sheet.append(...(await buildPages(await read())));
    document.body.append(sheet);

    // On a Mac the call returns while the dialog is still open, so the pages stay
    // until the person is back in the window.
    const clear = () => {
      sheet.remove();
      window.removeEventListener('pointerdown', clear, true);
      window.removeEventListener('keydown', clear, true);
      clearLast = () => {};
    };
    clearLast = clear;
    window.addEventListener('pointerdown', clear, true);
    window.addEventListener('keydown', clear, true);

    // Tauri replaces `window.print` on a Mac with a call that can be refused.
    await (window.print() as unknown as Promise<void> | undefined);
  } finally {
    running = false;
  }
}
