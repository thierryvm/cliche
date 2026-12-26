import { AlertTriangle } from 'lucide-react';
import { t } from '../../i18n/translate';

interface UnsavedNoteProps {
  readonly busy: boolean;
  readonly onSave: () => void;
  readonly onDiscard: () => void;
  readonly onStay: () => void;
}

/**
 * Asked before leaving the editor with work in it. Losing an arrow is annoying;
 * losing a mask leaves the secret in the tray, readable, and nobody told.
 */
export default function UnsavedNote({ busy, onSave, onDiscard, onStay }: UnsavedNoteProps) {
  return (
    <div className="c-note c-note--warning s-note-with-action" role="alertdialog" aria-label={t('Modifications non enregistrées')}>
      <div className="s-note-with-action__text">
        <AlertTriangle size={16} strokeWidth={2} aria-hidden="true" />
        <span>
          <strong>{t('Pas encore enregistré.')}</strong> {t('Si vous quittez maintenant, vos masques et annotations sont perdus, et la capture reste dans le bac sans aucun masque.')}
        </span>
      </div>
      <div className="s-batch-bar__group">
        <button
          type="button"
          className="s-btn-compact s-btn-compact--primary"
          disabled={busy}
          autoFocus
          onClick={onSave}
        >
          {t('Enregistrer & Copier')}
        </button>
        <button type="button" className="s-btn-compact s-btn-compact--danger" onClick={onDiscard}>
          {t('Quitter sans enregistrer')}
        </button>
        <button type="button" className="s-btn-compact" onClick={onStay}>
          {t('Continuer à annoter')}
        </button>
      </div>
    </div>
  );
}
