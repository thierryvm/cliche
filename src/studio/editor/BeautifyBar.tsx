import { useEffect, useRef } from 'react';
import { Sparkles, X } from 'lucide-react';

import { UI_STRINGS } from '../../strings';
import { BEAUTIFY_BACKGROUNDS } from '../annotations';
import type { BeautifyOptions } from '../annotations';
import { BEAUTIFY_PADDINGS, BEAUTIFY_RADII } from './constants';
import { t } from '../../i18n/translate';

interface BeautifyBarProps {
  readonly beautify: BeautifyOptions;
  readonly triggerRef: React.RefObject<HTMLButtonElement | null>;
  readonly onChange: (updater: (prev: BeautifyOptions) => BeautifyOptions) => void;
  readonly onClose: () => void;
}

export default function BeautifyBar({
  beautify,
  triggerRef,
  onChange,
  onClose,
}: BeautifyBarProps) {
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (popoverRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      onClose();
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [onClose, triggerRef]);

  return (
    <div
      ref={popoverRef}
      className="s-editor__frame-popover"
      role="dialog"
      aria-label={t('Options du cadre')}
    >
      <div className="s-editor__frame-popover-head">
        <div className="s-editor__frame-popover-title">
          <Sparkles size={14} strokeWidth={2} aria-hidden="true" />
          <span>{t('Cadre & fond dégradé')}</span>
        </div>
        <div className="s-editor__cluster">
          <button
            type="button"
            className="s-tool-btn s-tool-btn--compact"
            aria-pressed={beautify.enabled}
            onClick={() => onChange((prev) => ({ ...prev, enabled: !prev.enabled }))}
          >
            {beautify.enabled ? t('Activé') : t('Désactivé')}
          </button>
          <button
            type="button"
            className="s-btn-compact s-btn-compact--icon"
            aria-label={UI_STRINGS.windowClose}
            onClick={onClose}
          >
            <X size={13} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="s-editor__frame-section">
        <span className="s-editor__mini-label">{t('Fond dégradé (12 thèmes)')}</span>
        <div className="s-grad-grid" role="group" aria-label={t('Fonds dégradés')}>
          {BEAUTIFY_BACKGROUNDS.map((bg) => (
            <button
              key={bg.id}
              type="button"
              className="s-grad-swatch"
              style={{ background: bg.css }}
              title={bg.label}
              aria-label={t('Fond {name}', { name: bg.label })}
              aria-pressed={beautify.backgroundId === bg.id}
              onClick={() => onChange((prev) => ({ ...prev, enabled: true, backgroundId: bg.id }))}
            />
          ))}
        </div>
      </div>

      <div className="s-editor__frame-controls">
        <div className="s-editor__cluster" role="group" aria-label={t('Marge extérieure')}>
          <span className="s-editor__mini-label">{t('Marge')}</span>
          {BEAUTIFY_PADDINGS.map((p) => (
            <button
              key={p.value}
              type="button"
              className="s-tool-btn s-tool-btn--compact"
              aria-pressed={beautify.padding === p.value}
              onClick={() => onChange((prev) => ({ ...prev, enabled: true, padding: p.value }))}
            >
              {p.label}
            </button>
          ))}
        </div>

        <span className="s-editor__divider" aria-hidden="true" />

        <div className="s-editor__cluster" role="group" aria-label={t('Coins arrondis')}>
          <span className="s-editor__mini-label">{t('Coins')}</span>
          {BEAUTIFY_RADII.map((r) => (
            <button
              key={r.value}
              type="button"
              className="s-tool-btn s-tool-btn--compact"
              aria-pressed={beautify.radius === r.value}
              onClick={() => onChange((prev) => ({ ...prev, enabled: true, radius: r.value }))}
            >
              {r.label}
            </button>
          ))}
        </div>

        <span className="s-editor__divider" aria-hidden="true" />

        <button
          type="button"
          className="s-tool-btn s-tool-btn--compact"
          aria-pressed={beautify.shadow}
          onClick={() => onChange((prev) => ({ ...prev, enabled: true, shadow: !prev.shadow }))}
        >
          {t('Ombre')}
        </button>
      </div>
    </div>
  );
}
