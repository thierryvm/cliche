
import { t, tn } from '../i18n/translate';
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
      label: t('Copier le lot ({n}) · Ctrl+V IA', { n: selectedCount }),
      sublabel: tn(
        selectedCount,
        '{n} vue cochée sur {total} — prête pour un seul Ctrl+V',
        '{n} vues cochées sur {total} — prêtes pour un seul Ctrl+V',
        { total: totalCount },
      ),
      disabled: false,
      count: selectedCount,
    };
  }

  return {
    label: t('Copier le lot ({n}) · Ctrl+V IA', { n: totalCount }),
    sublabel:
      totalCount === 1
        ? t('1 vue du bac prête pour un Ctrl+V dans ton IA, PR ou chat')
        : t('Toutes les {n} vues partent par défaut — clique sur une miniature pour choisir un sous-lot', {
            n: totalCount,
          }),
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
