/*
 * The « Quoi de neuf » window: shown over the application after an update,
 * until it is closed once.
 *
 * It is the dialog the window and monitor pickers already use (`s-modal`), with
 * two differences, both because this one opens BY ITSELF and closing it is
 * remembered for good:
 *   - a press outside does not close it. Somebody who was already reaching for
 *     « Capturer » would dismiss news they never saw;
 *   - it leaves the title bar free, so the window can still be moved, minimised
 *     or closed on the first press.
 */

import { useEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { Heart, Sparkles, X } from 'lucide-react';

import ReleaseChanges from './ReleaseChanges';
import { HIGHLIGHT_COUNT } from './changelog';
import type { Release } from './changelog';
import { t } from './i18n/translate';
import { UI_STRINGS } from './strings';

import './studio/studio.css';

interface WhatsNewProps {
  /** Newest first, and never empty: `App` does not draw this for nothing. */
  readonly releases: readonly [Release, ...Release[]];
  readonly onClose: () => void;
  readonly onOpenHistory: () => void;
  readonly onSupport?: (() => void) | undefined;
}

export default function WhatsNew({ releases, onClose, onOpenHistory, onSupport }: WhatsNewProps) {
  const [latest, ...earlier] = releases;
  const dialog = useRef<HTMLDivElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const before = document.activeElement;
    confirm.current?.focus();
    return () => {
      if (before instanceof HTMLElement) before.focus();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      // The editor closes on Escape as well, and it can be open underneath when
      // a capture was taken by shortcut. One press closes one thing.
      event.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [onClose]);

  /** Keeps Tab inside the dialog: what is behind it cannot be used. */
  const keepFocusInside = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return;
    const buttons = dialog.current?.querySelectorAll('button');
    const first = buttons?.[0];
    const last = buttons?.[buttons.length - 1];
    const focused = document.activeElement;
    // The dialog itself holds the focus after a press on its text.
    if (event.shiftKey && (focused === first || focused === dialog.current)) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && focused === last) {
      event.preventDefault();
      first?.focus();
    }
  };

  return (
    <div
      ref={dialog}
      className="s-modal-backdrop s-modal-backdrop--below-titlebar"
      role="dialog"
      aria-modal="true"
      aria-labelledby="whats-new-title"
      tabIndex={-1}
      onKeyDown={keepFocusInside}
    >
      <div className="s-modal">
        <div className="s-modal__header">
          <div className="s-panel__title-row">
            <Sparkles size={20} strokeWidth={2} aria-hidden="true" />
            <h2 className="s-heading" id="whats-new-title">
              {UI_STRINGS.whatsNewTitle}
            </h2>
            <span className="s-badge">v{latest.version}</span>
          </div>
          <button
            type="button"
            className="s-btn-compact s-btn-compact--icon"
            aria-label={UI_STRINGS.windowClose}
            title={UI_STRINGS.windowClose}
            onClick={onClose}
          >
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        {/* Focusable, so the arrow keys can scroll it: it holds no button, and
            WebKit does not make a scrolling area reachable on its own. */}
        <div className="s-modal__list" role="group" aria-label={latest.title} tabIndex={0}>
          <h3 className="s-guide-card__title">{latest.title}</h3>
          <ReleaseChanges changes={latest.changes.slice(0, HIGHLIGHT_COUNT)} />

          {earlier.length > 0 && (
            <>
              <h3 className="s-guide-card__title">{UI_STRINGS.whatsNewEarlier}</h3>
              <ul className="s-changes">
                {earlier.map((release) => (
                  <li key={release.version} className="s-changes__item">
                    <span className="s-badge">v{release.version}</span>
                    <span>{release.title}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        {onSupport && (
          <p className="s-support-line">
            <Heart className="s-heart" size={14} strokeWidth={2} aria-hidden="true" />
            <span>{t('Cliché vous fait gagner du temps ?')}</span>
            <button type="button" className="s-inline-link" onClick={onSupport}>
              {t('Offrez-lui un café')}
            </button>
          </p>
        )}

        <div className="s-modal__footer">
          <button type="button" className="s-btn-compact" onClick={onOpenHistory}>
            {UI_STRINGS.whatsNewHistory}
          </button>
          <button
            ref={confirm}
            type="button"
            className="s-btn-compact s-btn-compact--primary"
            onClick={onClose}
          >
            {UI_STRINGS.whatsNewDismiss}
          </button>
        </div>
      </div>
    </div>
  );
}
