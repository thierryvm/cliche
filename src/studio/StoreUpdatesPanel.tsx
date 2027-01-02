import { Download } from 'lucide-react';

import { t } from '../i18n/translate';
import { GitHubEditionRow } from './GitHubEditionOffer';

interface StoreUpdatesPanelProps {
  readonly appVersion: string;
}

/**
 * The "Mises à jour" section of the Microsoft Store edition. It replaces the
 * GitHub controls because the Store delivers the updates there, and Rust refuses
 * both updater commands (`src-tauri/src/packaged.rs`).
 */
export default function StoreUpdatesPanel({ appVersion }: StoreUpdatesPanelProps) {
  return (
    <section className="s-panel" aria-label={t('Mises à jour de Cliché Studio')}>
      <div className="s-panel__header">
        <div className="s-panel__title-row">
          <Download size={18} strokeWidth={2} aria-hidden="true" />
          <h2 className="s-heading">{t('Mises à jour')}</h2>
        </div>
      </div>

      <p className="s-panel__sub">
        {t('Les mises à jour arrivent par le Microsoft Store. Cliché ne se connecte pas à GitHub pour les chercher.')}
      </p>

      <div className="s-setting-row">
        <div className="s-setting-row__info">
          <span className="s-setting-row__label">{t('Version installée : v{version}', { version: appVersion })}</span>
          <span className="s-setting-row__desc">
            {t("Pour en chercher une tout de suite, ouvrez l'application Microsoft Store.")}
          </span>
        </div>
      </div>

      <GitHubEditionRow />
    </section>
  );
}
