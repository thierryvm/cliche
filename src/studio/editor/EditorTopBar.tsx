import { ArrowLeft, Check, Pencil, Pin, Printer, Redo2, Trash2, Undo2 } from 'lucide-react';
import { t } from '../../i18n/translate';

interface EditorTopBarProps {
  readonly itemLabel: string;
  readonly editingTitle: boolean;
  readonly titleDraft: string;
  readonly dimsLabel: string;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly canDeleteSelected: boolean;
  readonly canClearAll: boolean;
  readonly canSave: boolean;
  readonly saving: boolean;
  readonly onClose: () => void;
  readonly onStartEditTitle: () => void;
  readonly onChangeTitleDraft: (value: string) => void;
  readonly onCommitTitleRename: () => void;
  readonly onCancelEditTitle: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onDeleteSelected: () => void;
  readonly onClearAll: () => void;
  readonly onPin: () => void;
  readonly onPrint: () => void;
  readonly onDuplicate: () => void;
  readonly onSaveAndCopy: () => void;
}

export default function EditorTopBar({
  itemLabel,
  editingTitle,
  titleDraft,
  dimsLabel,
  canUndo,
  canRedo,
  canDeleteSelected,
  canClearAll,
  canSave,
  saving,
  onClose,
  onStartEditTitle,
  onChangeTitleDraft,
  onCommitTitleRename,
  onCancelEditTitle,
  onUndo,
  onRedo,
  onDeleteSelected,
  onClearAll,
  onPin,
  onPrint,
  onDuplicate,
  onSaveAndCopy,
}: EditorTopBarProps) {
  return (
    <div className="s-editor__top">
      <div className="s-editor__top-group">
        <button type="button" className="s-btn-compact" onClick={onClose}>
          <ArrowLeft size={15} strokeWidth={2} aria-hidden="true" />
          <span>{t('Retour au bac')}</span>
        </button>
        {editingTitle ? (
          <input
            type="text"
            className="s-editor__title-input"
            value={titleDraft}
            autoFocus
            aria-label={t('Renommer cette capture')}
            onChange={(event) => onChangeTitleDraft(event.target.value)}
            onBlur={onCommitTitleRename}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                onCommitTitleRename();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                onCancelEditTitle();
              }
            }}
          />
        ) : (
          <button
            type="button"
            className="s-editor__title-btn"
            title={t('{label} — Cliquer pour renommer', { label: itemLabel })}
            onClick={onStartEditTitle}
          >
            <span className="s-editor__title-text">{itemLabel}</span>
            <Pencil size={12} strokeWidth={2} aria-hidden="true" />
          </button>
        )}
        <span className="s-card__dims">{dimsLabel}</span>
      </div>

      <div className="s-editor__top-group">
        <button
          type="button"
          className="s-btn-compact s-btn-compact--icon"
          title={t('Annuler (Ctrl+Z)')}
          aria-label={t('Annuler|undo')}
          disabled={!canUndo}
          onClick={onUndo}
        >
          <Undo2 size={15} strokeWidth={2} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="s-btn-compact s-btn-compact--icon"
          title={t('Rétablir (Ctrl+Y)')}
          aria-label={t('Rétablir')}
          disabled={!canRedo}
          onClick={onRedo}
        >
          <Redo2 size={15} strokeWidth={2} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="s-btn-compact s-btn-compact--danger"
          title={t("Supprimer l'élément sélectionné (Suppr)")}
          aria-label={t("Supprimer l'élément sélectionné")}
          disabled={!canDeleteSelected}
          onClick={onDeleteSelected}
        >
          <Trash2 size={14} strokeWidth={2} aria-hidden="true" />
          <span>{t('Supprimer')}</span>
        </button>
        <button
          type="button"
          className="s-btn-compact s-btn-compact--danger"
          disabled={!canClearAll}
          onClick={onClearAll}
        >
          {t('Effacer tout')}
        </button>
        <button
          type="button"
          className="s-btn-compact"
          title={t('Épingler cette image au-dessus du bureau')}
          onClick={onPin}
        >
          <Pin size={15} strokeWidth={2} aria-hidden="true" />
          <span>{t('Épingler')}</span>
        </button>
        <button
          type="button"
          className="s-btn-compact"
          title={t('Imprimer cette image avec ses masques et annotations (Ctrl+P)')}
          disabled={!canSave}
          onClick={onPrint}
        >
          <Printer size={15} strokeWidth={2} aria-hidden="true" />
          <span>{t('Imprimer')}</span>
        </button>
        <button
          type="button"
          className="s-btn-compact"
          disabled={!canSave}
          onClick={onDuplicate}
        >
          {t('Dupliquer')}
        </button>
        <button
          type="button"
          className="s-btn-compact s-btn-compact--primary"
          disabled={!canSave}
          onClick={onSaveAndCopy}
        >
          <Check size={15} strokeWidth={2.2} aria-hidden="true" />
          <span>{saving ? t('Enregistrement…') : t('Enregistrer & Copier')}</span>
        </button>
      </div>
    </div>
  );
}
