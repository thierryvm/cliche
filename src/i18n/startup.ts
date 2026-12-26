/** Asks Rust which language to speak, once, before the interface is loaded. */

import { invoke, isTauri } from '@tauri-apps/api/core';

import { isLanguage, setLanguage } from './language';

const RETRY_MS = 50;
const TRIES = 60;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function settleLanguage(): Promise<void> {
  // A plain browser tab has no preference to read: `?lang=en` in the address decides.
  if (!isTauri()) return;

  // This page can be ready before Rust has read the preferences, and it then answers
  // with an error. After three seconds, French is better than an empty window.
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    try {
      const answer = await invoke<{ readonly interfaceLanguage: unknown }>('get_studio_prefs');
      if (isLanguage(answer.interfaceLanguage)) setLanguage(answer.interfaceLanguage);
      return;
    } catch {
      await wait(RETRY_MS);
    }
  }
  console.error('[cliche] the language could not be read, staying in French');
}
