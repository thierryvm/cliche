import { useCallback, useEffect, useRef, useState } from 'react';
import { AppWindow, RefreshCw, X } from 'lucide-react';

import { Glyph, ICON } from '../design/Glyph';
import { UI_STRINGS } from '../strings';
import { listCaptureWindows } from './api';
import type { WindowCandidate } from './api';

import './studio.css';
import { t } from '../i18n/translate';

interface WindowPickerProps {
  readonly onSelect: (windowId: number, isSelf: boolean) => void;
  readonly onClose: () => void;
}

export default function WindowPicker({ onSelect, onClose }: WindowPickerProps) {
  const [windows, setWindows] = useState<readonly WindowCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    listCaptureWindows().then(
      (found) => {
        setWindows(found);
        setLoading(false);
      },
      (reason: unknown) => {
        setError(reason instanceof Error ? reason.message : String(reason));
        setLoading(false);
      },
    );
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const dialogRef = useRef<HTMLDivElement>(null);

  // The keyboard starts on the list, and stays in this window while it is open.
  useEffect(() => {
    if (loading) return;
    const box = dialogRef.current;
    (box?.querySelector<HTMLElement>('.s-win-row') ?? box?.querySelector('button'))?.focus();
  }, [loading]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
      if (event.key === 'Tab') {
        const buttons = [...(dialogRef.current?.querySelectorAll('button') ?? [])];
        const at = buttons.findIndex((button) => button === document.activeElement);
        const next = at + (event.shiftKey ? -1 : 1);
        if (at === -1 || next < 0 || next >= buttons.length) {
          event.preventDefault();
          buttons.at(event.shiftKey ? -1 : 0)?.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      ref={dialogRef}
      className="s-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={UI_STRINGS.captureWindow}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="s-modal">
        <div className="s-modal__header">
          <div className="s-panel__title-row">
            <AppWindow size={20} strokeWidth={2} aria-hidden="true" />
            <h2 className="s-heading">{t('Choisir une fenêtre ouverte')}</h2>
          </div>
          <div className="s-editor__top-group">
            <button
              type="button"
              className="s-btn-compact s-btn-compact--icon"
              aria-label={t('Actualiser la liste')}
              title={t('Actualiser la liste')}
              onClick={load}
            >
              <RefreshCw size={15} strokeWidth={2} aria-hidden="true" />
            </button>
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
        </div>

        <div className="s-modal__list">
          {loading && <p className="c-hint">{t('Recherche des fenêtres visibles…')}</p>}

          {error !== null && (
            <div className="c-note c-note--danger" role="alert">
              <Glyph d={ICON.alert} />
              <span>
                <strong>{UI_STRINGS.failure}</strong> — {error}
              </span>
            </div>
          )}

          {!loading && error === null && windows.length === 0 && (
            <p className="c-hint">
              {t('Aucune fenêtre ouverte détectée (les fenêtres réduites et overlays système sont masqués).')}
            </p>
          )}

          {!loading &&
            windows.map((win) => (
              <button
                key={win.id}
                type="button"
                className="s-win-row"
                onClick={() => onSelect(win.id, win.isSelf === true)}
              >
                <span className="s-win-row__text">
                  <span className="s-win-row__title" title={win.title}>
                    {win.title}
                    {win.isSelf ? t(' · Cette fenêtre') : ''}
                  </span>
                  <span className="s-win-row__app" title={win.appName}>
                    {win.isSelf
                      ? t('Cliché Studio (auto-capture sans masquer la fenêtre)')
                      : win.appName !== ''
                        ? win.appName
                        : t('Application Windows')}
                  </span>
                </span>
                <span className="s-card__dims">
                  {win.width}×{win.height}
                </span>
              </button>
            ))}
        </div>
      </div>
    </div>
  );
}
