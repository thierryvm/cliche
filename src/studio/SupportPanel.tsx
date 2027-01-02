/** « Soutenir Cliché »: a sincere word in the settings, and the two donation pages. */

import { Coffee, ExternalLink, Heart } from 'lucide-react';
import { useState } from 'react';
import type { Ref } from 'react';

import { t } from '../i18n/translate';
import { openSupportPage } from './api';
import type { SupportPage } from './api';
import { SUPPORT_PAGES } from './support-pages';

interface SupportPanelProps {
  readonly section: Ref<HTMLElement>;
}

export default function SupportPanel({ section }: SupportPanelProps) {
  const [failed, setFailed] = useState(false);
  const open = (page: SupportPage) => {
    setFailed(false);
    openSupportPage(page).catch(() => setFailed(true));
  };

  return (
    <section ref={section} className="s-panel s-support" tabIndex={-1} aria-label={t('Soutenir Cliché')}>
      <div className="s-panel__header">
        <div className="s-panel__title-row">
          <Heart className="s-heart" size={18} strokeWidth={2} aria-hidden="true" />
          <h2 className="s-heading">{t('Soutenir Cliché')}</h2>
        </div>
        <span className="s-badge">{t('Don libre')}</span>
      </div>
      <p className="s-support__ask">{t('Cliché vous fait gagner du temps ? Offrez-lui un café.')}</p>
      <p className="s-panel__sub">
        {t('Gratuit et sans pub, grâce à vous. Une seule personne développe Cliché, sur son temps libre. Un don ne débloque rien : vous avez déjà tout.')}
      </p>
      <div className="s-support__actions">
        {SUPPORT_PAGES.koFi && (
          <button type="button" className="s-btn-compact s-btn-compact--primary" onClick={() => open('ko-fi')}>
            <Coffee size={14} strokeWidth={2} aria-hidden="true" />
            <span>{t('Offrir un café sur Ko-fi')}</span>
          </button>
        )}
        {SUPPORT_PAGES.gitHub && (
          <button type="button" className="s-btn-compact" onClick={() => open('github-sponsors')}>
            <ExternalLink size={14} strokeWidth={2} aria-hidden="true" />
            <span>{t('Soutenir sur GitHub Sponsors')}</span>
          </button>
        )}
        <span className="s-support__note">
          {t('La page s’ouvre dans votre navigateur. Cliché ne voit ni votre nom, ni votre paiement.')}
        </span>
      </div>
      {failed && <p role="alert">{t('Impossible d’ouvrir la page dans votre navigateur.')}</p>}
    </section>
  );
}
