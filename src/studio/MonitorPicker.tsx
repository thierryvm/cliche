import { useCallback, useEffect, useState } from 'react';
import { Monitor, RefreshCw, X } from 'lucide-react';

import { Glyph, ICON } from '../design/Glyph';
import { UI_STRINGS } from '../strings';
import { listCaptureMonitors } from './api';
import type { MonitorCandidate } from './api';

import './studio.css';
import { t, tn } from '../i18n/translate';

/** What the screen is chosen for: a capture, or a GIF or a video. */
export type PickerMode = 'region' | 'screen' | 'zone-film' | 'screen-film';

interface MonitorPickerProps {
  readonly mode: PickerMode;
  readonly initialMonitors: readonly MonitorCandidate[];
  readonly onSelect: (monitorId: number, rememberAsDefault: boolean) => void;
  readonly onMonitorsUpdated: (monitors: readonly MonitorCandidate[]) => void;
  readonly onClose: () => void;
}

export default function MonitorPicker({
  mode,
  initialMonitors,
  onSelect,
  onMonitorsUpdated,
  onClose,
}: MonitorPickerProps) {
  const [monitors, setMonitors] = useState<readonly MonitorCandidate[]>(initialMonitors);
  const [remember, setRemember] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    listCaptureMonitors().then(
      (found) => {
        setMonitors(found);
        onMonitorsUpdated(found);
        setLoading(false);
      },
      (reason: unknown) => {
        setError(reason instanceof Error ? reason.message : String(reason));
        setLoading(false);
      },
    );
  }, [onMonitorsUpdated]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  // Sort spatially left-to-right (then top-to-bottom) to mirror the user's real desk layout
  const arranged = [...monitors].sort((a, b) => a.x - b.x || a.y - b.y);

  const describePosition = (mon: MonitorCandidate, idx: number, total: number): string => {
    if (mon.isPrimary) return t('Moniteur principal');
    if (total === 2) {
      return idx === 0 ? t('À gauche') : t('À droite');
    }
    return t('Position ({x}, {y})', { x: mon.x, y: mon.y });
  };

  return (
    <div
      className="s-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t('Choisir le moniteur cible')}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="s-modal s-modal--wide">
        <div className="s-modal__header">
          <div className="s-panel__title-row">
            <Monitor size={20} strokeWidth={2} aria-hidden="true" />
            <h2 className="s-heading">
              {mode === 'screen'
                ? t('Choisir le moniteur à photographier')
                : mode === 'zone-film'
                  ? t('Choisir le moniteur où filmer une zone')
                  : mode === 'screen-film'
                    ? t('Choisir le moniteur à filmer')
                  : t('Choisir le moniteur pour découper la zone')}
            </h2>
          </div>
          <div className="s-editor__top-group">
            <button
              type="button"
              className="s-btn-compact s-btn-compact--icon"
              aria-label={t('Actualiser les moniteurs détectés')}
              title={t('Actualiser les moniteurs détectés')}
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

        <p className="s-modal__sub">
          {tn(
            arranged.length,
            'Disposition physique détectée de gauche à droite ({n} moniteur connecté). Cliquez sur celui à utiliser :',
            'Disposition physique détectée de gauche à droite ({n} moniteurs connectés). Cliquez sur celui à utiliser :',
          )}
        </p>

        {error !== null && (
          <div className="c-note c-note--danger" role="alert">
            <Glyph d={ICON.alert} />
            <span>
              <strong>{UI_STRINGS.failure}</strong> — {error}
            </span>
          </div>
        )}

        <div className="s-monitor-grid">
          {arranged.map((mon, idx) => {
            const scalePct = Math.round(mon.scaleFactor * 100);
            return (
              <button
                key={mon.id}
                type="button"
                className={
                  mon.isPrimary
                    ? 's-monitor-card s-monitor-card--primary'
                    : 's-monitor-card'
                }
                disabled={loading}
                onClick={() => onSelect(mon.id, remember)}
              >
                <div className="s-monitor-card__screen">
                  <span className="s-monitor-card__index">{idx + 1}</span>
                  <span className="s-monitor-card__res">
                    {mon.width} × {mon.height}
                  </span>
                </div>
                <div className="s-monitor-card__meta">
                  <span className="s-monitor-card__name">{mon.name}</span>
                  <span className="s-monitor-card__pos">
                    {describePosition(mon, idx, arranged.length)} · {scalePct} %
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <label className="s-modal__check">
          <input
            type="checkbox"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
          />
          <span>{t("Mémoriser ce moniteur comme cible fixe (modifiable en haut de l'accueil)")}</span>
        </label>
      </div>
    </div>
  );
}
