/**
 * Leaving the GitHub edition for the Microsoft Store one: a notice at the top of the
 * window, and the same two steps in the settings for whoever closed it.
 */

import { FolderInput, Trash2, X } from 'lucide-react';

import { t } from '../i18n/translate';
import { useGitHubEdition } from './useGitHubEdition';
import type { GitHubEditionOffer } from './useGitHubEdition';

function StepButton({ offer }: { readonly offer: GitHubEditionOffer }) {
  if (offer.step === 'import') {
    return (
      <button
        type="button"
        className="s-btn-compact s-btn-compact--primary"
        disabled={offer.busy}
        onClick={offer.takeOver}
      >
        <FolderInput size={14} strokeWidth={2} aria-hidden="true" />
        <span>{offer.busy ? t('Copie en cours…') : t('Reprendre mes réglages et mes captures')}</span>
      </button>
    );
  }
  return (
    <button type="button" className="s-btn-compact s-btn-compact--primary" onClick={offer.uninstall}>
      <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
      <span>{t("Désinstaller l'ancienne version")}</span>
    </button>
  );
}

function sentence(offer: GitHubEditionOffer): string {
  if (offer.error !== null) return offer.error;
  return offer.step === 'import'
    ? t("L'ancienne version de Cliché, celle de GitHub, a laissé des réglages ou des captures. Ils seront copiés, sans rien lui retirer.")
    : t("L'ancienne version de Cliché, celle de GitHub, est encore installée. Vous n'en avez plus besoin ici.");
}

export function GitHubEditionNotice() {
  const offer = useGitHubEdition();
  if (offer.step === 'none' || offer.dismissed) return null;
  return (
    <div className="s-update-notice" role="status" aria-live="polite">
      <div className="s-update-notice__left">
        <FolderInput size={16} strokeWidth={2} aria-hidden="true" />
        <span>{sentence(offer)}</span>
      </div>
      <div className="s-update-notice__actions">
        <StepButton offer={offer} />
        <button
          type="button"
          className="s-btn-compact s-btn-compact--icon"
          aria-label={t('Ne plus proposer (reste possible dans Réglages)')}
          title={t('Ne plus proposer (reste possible dans Réglages)')}
          onClick={offer.dismiss}
        >
          <X size={14} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function GitHubEditionRow() {
  const offer = useGitHubEdition();
  if (offer.step === 'none') return null;
  return (
    <div className="s-setting-row">
      <div className="s-setting-row__info">
        <span className="s-setting-row__label">{t('Ancienne version (GitHub)')}</span>
        <span className="s-setting-row__desc" role="status">
          {sentence(offer)}
        </span>
      </div>
      <StepButton offer={offer} />
    </div>
  );
}
