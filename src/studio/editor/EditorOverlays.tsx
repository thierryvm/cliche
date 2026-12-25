import { Copy, X } from 'lucide-react';

import { UI_STRINGS } from '../../strings';
import type { CropBox } from '../annotations';
import type { PendingTextState, PickedColorState } from './types';
import { t } from '../../i18n/translate';

interface EditorOverlaysProps {
  readonly pendingText: PendingTextState | null;
  readonly pickedColor: PickedColorState | null;
  readonly cropBox: CropBox | null;
  readonly onChangePendingText: (value: string) => void;
  readonly onCommitPendingText: () => void;
  readonly onCancelPendingText: () => void;
  readonly onCopyPickedHex: () => void;
  readonly onUsePickedColor: (hex: string) => void;
  readonly onDismissPickedColor: () => void;
  readonly onApplyCrop: () => void;
  readonly onCancelCrop: () => void;
}

export default function EditorOverlays({
  pendingText,
  pickedColor,
  cropBox,
  onChangePendingText,
  onCommitPendingText,
  onCancelPendingText,
  onCopyPickedHex,
  onUsePickedColor,
  onDismissPickedColor,
  onApplyCrop,
  onCancelCrop,
}: EditorOverlaysProps) {
  return (
    <>
      {pendingText && (
        <div
          className="s-editor__text-pop"
          style={{ left: pendingText.stageX, top: pendingText.stageY }}
        >
          <input
            type="text"
            className="s-editor__text-input"
            placeholder={t('Saisissez une note…')}
            autoFocus
            value={pendingText.value}
            onChange={(event) => onChangePendingText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                onCommitPendingText();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                onCancelPendingText();
              }
            }}
          />
          <button
            type="button"
            className="s-btn-compact s-btn-compact--primary"
            onClick={onCommitPendingText}
          >
            OK
          </button>
        </div>
      )}

      {pickedColor && (
        <div className="s-editor__eyedropper-bar" role="status" aria-live="polite">
          <span
            className="s-editor__eyedropper-dot"
            style={{ backgroundColor: pickedColor.hex }}
            aria-hidden="true"
          />
          <span className="s-editor__eyedropper-hex">{pickedColor.hex}</span>
          <span className="s-editor__eyedropper-rgb">{pickedColor.rgb}</span>
          <button type="button" className="s-btn-compact" onClick={onCopyPickedHex}>
            <Copy size={13} strokeWidth={2} aria-hidden="true" />
            <span>{pickedColor.copied ? t('Copié !') : t('Copier HEX')}</span>
          </button>
          <button
            type="button"
            className="s-btn-compact s-btn-compact--primary"
            onClick={() => onUsePickedColor(pickedColor.hex)}
          >
            {t('Utiliser')}
          </button>
          <button
            type="button"
            className="s-btn-compact s-btn-compact--icon"
            aria-label={UI_STRINGS.windowClose}
            onClick={onDismissPickedColor}
          >
            <X size={13} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      )}

      {cropBox && cropBox.w >= 16 && cropBox.h >= 16 && (
        <div className="s-editor__crop-bar">
          <span className="s-card__dims">
            {t('Recadrage :')} {Math.round(cropBox.w)}×{Math.round(cropBox.h)}
          </span>
          <button
            type="button"
            className="s-btn-compact s-btn-compact--primary"
            onClick={onApplyCrop}
          >
            {t('Appliquer & Enregistrer')}
          </button>
          <button type="button" className="s-btn-compact" onClick={onCancelCrop}>
            {t('Annuler')}
          </button>
        </div>
      )}
    </>
  );
}
