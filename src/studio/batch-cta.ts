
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

/** `batchCount` is what leaves when nothing is ticked: the captures not copied yet. */
export function describeBatchCta(
  totalCount: number,
  selectedCount: number,
  batchCount: number,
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

  if (batchCount === 0) {
    return {
      label: t('Copier le lot · Ctrl+V IA'),
      sublabel: t('Aucune nouvelle vue : cliquez sur celles à copier, ou « Tout cocher »'),
      disabled: true,
      count: 0,
    };
  }

  return {
    label: t('Copier le lot ({n}) · Ctrl+V IA', { n: batchCount }),
    sublabel:
      batchCount < totalCount
        ? tn(
            batchCount,
            'La nouvelle vue part seule — cliquez sur une miniature pour choisir vous-même',
            'Les {n} nouvelles vues partent — cliquez sur une miniature pour choisir vous-même',
          )
        : totalCount === 1
          ? t('1 vue du bac prête pour un Ctrl+V dans votre IA, PR ou chat')
          : t('Toutes les {n} vues partent par défaut — cliquez sur une miniature pour choisir un sous-lot', {
              n: totalCount,
            }),
    disabled: false,
    count: batchCount,
  };
}

export function describeTrayCardState(options: {
  readonly isSelected: boolean;
  readonly selectionOrder: number;
  /** Whether the next batch copy leaves this one behind while taking others. */
  readonly isLeftOut: boolean;
  readonly isCopied: boolean;
}): TrayCardVisualState {
  return {
    pillLabel: options.isSelected ? `#${options.selectionOrder}` : t('Sélectionner'),
    isDimmed: options.isLeftOut,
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
