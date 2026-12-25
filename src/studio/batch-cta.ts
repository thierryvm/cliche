
import { t } from '../i18n/translate';
export interface BatchCtaSummary {
  readonly label: string;
  readonly sublabel: string;
  readonly disabled: boolean;
  readonly count: number;
}

export interface TrayCardVisualState {
  readonly pillLabel: string;
  readonly isDimmed: boolean;
  readonly isCopied: boolean;
}

export function describeBatchCta(
  totalCount: number,
  selectedCount: number,
): BatchCtaSummary {
  if (totalCount === 0) {
    return {
      label: t('Copier le lot · Ctrl+V IA'),
      sublabel: t('Prenez 1 ou plusieurs vues ci-dessus pour tout coller en un seul Ctrl+V'),
      disabled: true,
      count: 0,
    };
  }

  if (selectedCount > 0) {
    return {
      label: `Copier le lot (${selectedCount}) · Ctrl+V IA`,
      sublabel: `${selectedCount} vue${selectedCount > 1 ? 's' : ''} cochée${selectedCount > 1 ? 's' : ''} sur ${totalCount} — prête${selectedCount > 1 ? 's' : ''} pour un seul Ctrl+V`,
      disabled: false,
      count: selectedCount,
    };
  }

  return {
    label: `Copier le lot (${totalCount}) · Ctrl+V IA`,
    sublabel:
      totalCount === 1
        ? '1 vue du bac prête pour un Ctrl+V dans ton IA, PR ou chat'
        : `Toutes les ${totalCount} vues partent par défaut — clique sur une miniature pour choisir un sous-lot`,
    disabled: false,
    count: totalCount,
  };
}

export function describeTrayCardState(options: {
  readonly isSelected: boolean;
  readonly selectionOrder: number;
  readonly hasActiveSelection: boolean;
  readonly isCopied: boolean;
}): TrayCardVisualState {
  return {
    pillLabel: options.isSelected ? `#${options.selectionOrder}` : t('Sélectionner'),
    isDimmed: options.hasActiveSelection && !options.isSelected,
    isCopied: options.isCopied,
  };
}

export function markCopiedIds(
  existing: readonly string[],
  newlyCopied: readonly string[],
): readonly string[] {
  if (newlyCopied.length === 0) return existing;
  const seen = new Set(existing);
  const next = [...existing];
  for (const id of newlyCopied) {
    if (!seen.has(id)) {
      seen.add(id);
      next.push(id);
    }
  }
  return next;
}

export function pruneIds(
  existing: readonly string[],
  validIds: ReadonlySet<string>,
): readonly string[] {
  return existing.filter((id) => validIds.has(id));
}
