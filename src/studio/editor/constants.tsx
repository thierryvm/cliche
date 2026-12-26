import {
  ArrowUpRight,
  Circle,
  Crop,
  Eraser,
  Highlighter,
  Minus,
  MousePointer2,
  Pen,
  Pipette,
  Ruler,
  Search,
  ShieldOff,
  Square,
  SunMedium,
  Type,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

import type {
  Annotation,
  BlurMode,
  MagnifierZoom,
  Point2D,
  ShapeFillMode,
  TextStyleMode,
  ToolKind,
} from '../annotations';
import { t } from '../../i18n/translate';

/** Circled "1" badge icon matching the numbered step markers drawn on canvas. */
export function StepBadgeIcon({
  size = 15,
  strokeWidth = 2,
}: {
  readonly size?: number | string | undefined;
  readonly strokeWidth?: number | string | undefined;
  readonly 'aria-hidden'?: boolean | 'true' | 'false' | undefined;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M10.5 9.5L12 8v8M10 16h4" />
    </svg>
  );
}

export type ToolIconComp = LucideIcon | typeof StepBadgeIcon;

export type ToolGroup = 'select' | 'draw' | 'privacy' | 'measure';

export interface ToolMeta {
  readonly kind: ToolKind;
  readonly label: string;
  readonly keyHint: string;
  readonly group: ToolGroup;
  readonly Icon: ToolIconComp;
}

export const TOOLS: readonly ToolMeta[] = [
  { kind: 'select', label: t('Déplacer'), keyHint: 'V', group: 'select', Icon: MousePointer2 },
  { kind: 'arrow', label: t('Flèche'), keyHint: 'A', group: 'draw', Icon: ArrowUpRight },
  { kind: 'line', label: t('Ligne'), keyHint: 'L', group: 'draw', Icon: Minus },
  { kind: 'rect', label: t('Rectangle'), keyHint: 'R', group: 'draw', Icon: Square },
  { kind: 'ellipse', label: t('Cercle'), keyHint: 'O', group: 'draw', Icon: Circle },
  { kind: 'pen', label: t('Stylet'), keyHint: 'P', group: 'draw', Icon: Pen },
  { kind: 'highlighter', label: t('Surligner'), keyHint: 'H', group: 'draw', Icon: Highlighter },
  { kind: 'text', label: t('Texte'), keyHint: 'T', group: 'draw', Icon: Type },
  { kind: 'step', label: t('Étape'), keyHint: 'N', group: 'draw', Icon: StepBadgeIcon },
  { kind: 'blur', label: t('Masquer'), keyHint: 'B', group: 'privacy', Icon: ShieldOff },
  { kind: 'spotlight', label: t('Projecteur'), keyHint: 'S', group: 'privacy', Icon: SunMedium },
  { kind: 'magnifier', label: t('Loupe'), keyHint: 'M', group: 'privacy', Icon: Search },
  { kind: 'eyedropper', label: t('Pipette'), keyHint: 'I', group: 'measure', Icon: Pipette },
  { kind: 'ruler', label: t('Règle'), keyHint: 'D', group: 'measure', Icon: Ruler },
  { kind: 'eraser', label: t('Gomme'), keyHint: 'E', group: 'measure', Icon: Eraser },
  { kind: 'crop', label: t('Recadrer'), keyHint: 'C', group: 'measure', Icon: Crop },
];

/** `hint` is the tooltip: the choice is made here, so the warning belongs here. */
export const BLUR_MODES: readonly {
  readonly id: BlurMode;
  readonly label: string;
  readonly hint: string;
}[] = [
  {
    id: 'mosaic',
    label: t('Mosaïque'),
    hint: t('Pour l’esthétique seulement : le texte dessous peut parfois être retrouvé'),
  },
  {
    id: 'soft',
    label: t('Flou doux'),
    hint: t('Pour l’esthétique seulement : le texte dessous peut être retrouvé'),
  },
  {
    id: 'solid',
    label: t('Noir plein'),
    hint: t('Pour un secret : rien ne reste sous le masque'),
  },
];

export const FILL_MODES: readonly { readonly id: ShapeFillMode; readonly label: string }[] = [
  { id: 'outline', label: t('Contour') },
  { id: 'tinted', label: t('Teinté') },
];

export const TEXT_STYLES: readonly { readonly id: TextStyleMode; readonly label: string }[] = [
  { id: 'pill', label: t('Pilule') },
  { id: 'plain', label: t('Sans fond') },
];

export const BEAUTIFY_PADDINGS: readonly { readonly value: 32 | 56 | 84; readonly label: string }[] =
  [
    { value: 32, label: 'S' },
    { value: 56, label: 'M' },
    { value: 84, label: 'L' },
  ];

export const BEAUTIFY_RADII: readonly { readonly value: 0 | 12 | 20; readonly label: string }[] = [
  { value: 0, label: '0' },
  { value: 12, label: '12' },
  { value: 20, label: '20' },
];

let nextAnnotationUid = 1;
export const uid = () => `ann-${Date.now()}-${nextAnnotationUid++}`;

export function resolveToolShortcuts(
  tools: readonly ToolMeta[],
  overrides: Readonly<Record<string, string>>,
): readonly ToolMeta[] {
  return tools.map((t) => ({
    ...t,
    keyHint: overrides[t.kind] ?? t.keyHint,
  }));
}

export interface DraftInitParams {
  readonly id: string;
  readonly tool: ToolKind;
  readonly pt: Point2D;
  readonly color: string;
  readonly strokeWidth: number;
  readonly fillMode: ShapeFillMode;
  readonly blurMode: BlurMode;
  readonly magnifierZoom: MagnifierZoom;
}

export function createInitialDraft(params: DraftInitParams): Annotation | null {
  const { id, tool, pt, color, strokeWidth, fillMode, blurMode, magnifierZoom } = params;
  switch (tool) {
    case 'arrow':
      return {
        id,
        kind: 'arrow',
        color,
        width: strokeWidth,
        x0: pt.x,
        y0: pt.y,
        x1: pt.x,
        y1: pt.y,
      };
    case 'line':
      return {
        id,
        kind: 'line',
        color,
        width: strokeWidth,
        x0: pt.x,
        y0: pt.y,
        x1: pt.x,
        y1: pt.y,
      };
    case 'ruler':
      return {
        id,
        kind: 'ruler',
        color: color === '#0f172a' ? '#0ea5e9' : color,
        width: strokeWidth,
        x0: pt.x,
        y0: pt.y,
        x1: pt.x,
        y1: pt.y,
      };
    case 'rect':
      return {
        id,
        kind: 'rect',
        color,
        width: strokeWidth,
        x: pt.x,
        y: pt.y,
        w: 0,
        h: 0,
        fillMode,
      };
    case 'ellipse':
      return {
        id,
        kind: 'ellipse',
        color,
        width: strokeWidth,
        x: pt.x,
        y: pt.y,
        w: 0,
        h: 0,
        fillMode,
      };
    case 'blur':
      return {
        id,
        kind: 'blur',
        color,
        width: strokeWidth,
        x: pt.x,
        y: pt.y,
        w: 0,
        h: 0,
        blockSize: Math.max(12, strokeWidth * 3),
        mode: blurMode,
      };
    case 'spotlight':
      return {
        id,
        kind: 'spotlight',
        color,
        width: strokeWidth,
        x: pt.x,
        y: pt.y,
        w: 0,
        h: 0,
      };
    case 'magnifier':
      return {
        id,
        kind: 'magnifier',
        color,
        width: strokeWidth,
        x: pt.x,
        y: pt.y,
        w: 0,
        h: 0,
        zoomFactor: magnifierZoom,
      };
    case 'pen':
    case 'highlighter':
      return { id, kind: tool, color, width: strokeWidth, points: [pt] };
    default:
      return null;
  }
}

export function isDraftWorthKeeping(draft: Annotation): boolean {
  if (draft.kind === 'pen' || draft.kind === 'highlighter') {
    return draft.points.length >= 2;
  }
  if (draft.kind === 'arrow' || draft.kind === 'line' || draft.kind === 'ruler') {
    return Math.hypot(draft.x1 - draft.x0, draft.y1 - draft.y0) >= 6;
  }
  if (
    draft.kind === 'rect' ||
    draft.kind === 'ellipse' ||
    draft.kind === 'blur' ||
    draft.kind === 'spotlight' ||
    draft.kind === 'magnifier'
  ) {
    return draft.w >= 6 && draft.h >= 6;
  }
  return true;
}
