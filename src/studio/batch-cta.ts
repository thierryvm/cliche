export interface BatchCtaSummary {
  readonly label: string;
  readonly sublabel: string;
  readonly disabled: boolean;
  readonly count: number;
}

export function describeBatchCta(
  totalCount: number,
  selectedCount: number,
): BatchCtaSummary {
  if (totalCount === 0) {
    return {
      label: 'Copier le lot · Ctrl+V IA',
      sublabel: 'Prenez 1 ou plusieurs vues ci-dessus pour tout coller en un seul Ctrl+V',
      disabled: true,
      count: 0,
    };
  }

  const count = selectedCount > 0 ? selectedCount : totalCount;
  const scope =
    selectedCount > 0
      ? `${count} vue${count > 1 ? 's' : ''} cochée${count > 1 ? 's' : ''}`
      : `${count} vue${count > 1 ? 's' : ''} du bac`;

  return {
    label: `Copier le lot (${count}) · Ctrl+V IA`,
    sublabel: `${scope} prête${count > 1 ? 's' : ''} pour un seul Ctrl+V dans ton IA, PR ou chat`,
    disabled: false,
    count,
  };
}
