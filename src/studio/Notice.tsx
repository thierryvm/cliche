/**
 * What went wrong outside the window: a shortcut or the menu near the clock. It
 * lives above the screens, because it can arrive while any of them is shown.
 */

import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';

import { onNotice } from './api';
import { TOAST_LONG_MS } from './toast';

export default function Notice() {
  const [text, setText] = useState<string | null>(null);

  useEffect(() => {
    const listening = onNotice(setText);
    return () => {
      listening.then(
        (stop) => stop(),
        () => {
          /* Plain browser tab outside Tauri. */
        },
      );
    };
  }, []);

  useEffect(() => {
    if (text === null) return;
    const id = window.setTimeout(() => setText(null), TOAST_LONG_MS);
    return () => window.clearTimeout(id);
  }, [text]);

  if (text === null) return null;
  return (
    <div className="s-toast s-toast--danger" role="alert">
      <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}
