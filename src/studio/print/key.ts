/** Ctrl+P, or Cmd+P on a Mac. AltGr counts as Ctrl+Alt on Windows: not that. */
export function isPrintKey(event: KeyboardEvent): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'p';
}

/**
 * Left alone, the webview answers Ctrl+P by printing the window itself: the
 * interface, or the frozen screen of the veil. Called once by each window.
 */
export function keepWebviewFromPrinting(): void {
  window.addEventListener('keydown', (event) => {
    if (isPrintKey(event)) event.preventDefault();
  });
}
