import { BEAUTIFY_BACKGROUNDS } from '../annotations';
import type { BeautifyOptions } from '../annotations';
import { BEAUTIFY_PADDINGS, BEAUTIFY_RADII } from './constants';

interface BeautifyBarProps {
  readonly beautify: BeautifyOptions;
  readonly onChange: (updater: (prev: BeautifyOptions) => BeautifyOptions) => void;
}

export default function BeautifyBar({ beautify, onChange }: BeautifyBarProps) {
  return (
    <div className="s-editor__beautify-bar" role="region" aria-label="Options Mode Vitrine">
      <button
        type="button"
        className="s-tool-btn s-tool-btn--compact"
        aria-pressed={beautify.enabled}
        onClick={() => onChange((prev) => ({ ...prev, enabled: !prev.enabled }))}
      >
        {beautify.enabled ? 'Cadre activé' : 'Cadre désactivé'}
      </button>

      <span className="s-editor__divider" aria-hidden="true" />

      <div className="s-swatch-group s-swatch-group--grads" role="group" aria-label="Fonds dégradés">
        {BEAUTIFY_BACKGROUNDS.map((bg) => (
          <button
            key={bg.id}
            type="button"
            className="s-grad-swatch"
            style={{ background: bg.css }}
            title={bg.label}
            aria-label={`Fond ${bg.label}`}
            aria-pressed={beautify.backgroundId === bg.id}
            onClick={() => onChange((prev) => ({ ...prev, enabled: true, backgroundId: bg.id }))}
          />
        ))}
      </div>

      <span className="s-editor__divider" aria-hidden="true" />

      <div className="s-editor__cluster" role="group" aria-label="Marge extérieure">
        <span className="s-editor__mini-label">Marge</span>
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

      <div className="s-editor__cluster" role="group" aria-label="Coins arrondis">
        <span className="s-editor__mini-label">Coins</span>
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
        Ombre
      </button>
    </div>
  );
}
