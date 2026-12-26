/**
 * The rules that keep a masked capture masked, as pure functions.
 *
 * Each one answers a way a secret got out while the person believed it was
 * covered: a blur that can be read back, a second mask that dragged the first
 * one away, an eraser that took a mask along, an editor closed before saving.
 * They live outside the components so that a test can hold them.
 */

import { hitTestAnnotation, patchAnnotation } from '../annotations';
import type { Annotation, BlurMode, CropBox, Point2D, TextStyleMode, ToolKind } from '../annotations';
import type { HiddenArea } from '../api';
import type { PendingTextState } from './types';
import { t } from '../../i18n/translate';

/**
 * What the mask tool and Auto-secrets draw unless told otherwise. `mosaic` and
 * `soft` stay one click away, but text under them has been recovered in tests,
 * so neither may be what somebody gets without asking.
 */
export const DEFAULT_BLUR_MODE: BlurMode = 'solid';

/** How far, in image pixels, the eraser reaches around a drawing. */
const ERASER_REACH = 16;

/**
 * Whether a press may grab the selected annotation, to move or resize it,
 * rather than start a new drawing.
 *
 * Never with the mask tool. A mask stays selected once drawn, and its handles
 * reach 14 px past its edges, about one line of text: masking the line below
 * used to drag the first mask along and uncover what it hid. Adjusting a mask is
 * what the move tool is for.
 */
export function mayGrabSelected(tool: ToolKind): boolean {
  return tool !== 'blur';
}

/**
 * What the eraser would remove here. A drawing can be reached from 16 px away; a
 * mask only from inside it, so that erasing the arrow next to a password does
 * not uncover the password.
 */
export function eraserTarget(
  annotations: readonly Annotation[],
  point: Point2D,
): string | undefined {
  for (let i = annotations.length - 1; i >= 0; i -= 1) {
    const item = annotations[i];
    if (!item) continue;
    const reach = item.kind === 'blur' ? 0 : ERASER_REACH;
    if (hitTestAnnotation([item], point, reach) !== undefined) return item.id;
  }
  return undefined;
}

export const PIN_NEEDS_SAVE =
  t('Pas encore épinglé : la fenêtre montrerait la capture sans vos masques. Faites « Enregistrer & Copier », puis épinglez-la depuis le bac.');

export const BATCH_LEFT_OUT =
  t('Cette capture n’est pas partie avec le lot : ses modifications ne sont pas enregistrées. Faites « Enregistrer & Copier », puis recopiez le lot.');

export interface EditorWork {
  readonly annotations: readonly Annotation[];
  readonly cropBox: CropBox | null;
  readonly framed: boolean;
  readonly pendingText: PendingTextState | null;
}

/** Whether closing the editor now would throw something away. */
export function hasUnsavedWork({ annotations, cropBox, framed, pendingText }: EditorWork): boolean {
  return (
    annotations.length > 0 ||
    cropBox !== null ||
    framed ||
    (pendingText !== null && pendingText.value.trim() !== '')
  );
}

/**
 * What the drawings cover, whatever the kind of mask. « OCR Texte » reads the
 * saved file, where those words are still in clear, so it is told to leave them
 * out. Corners are put in order: a mask can be drawn from right to left.
 */
export function hiddenAreas(annotations: readonly Annotation[]): readonly HiddenArea[] {
  return annotations.flatMap((item) =>
    item.kind === 'blur'
      ? [
          {
            x: Math.min(item.x, item.x + item.w),
            y: Math.min(item.y, item.y + item.h),
            w: Math.abs(item.w),
            h: Math.abs(item.h),
          },
        ]
      : [],
  );
}

export interface TextInkOptions {
  readonly id: string;
  readonly color: string;
  readonly strokeWidth: number;
  readonly textStyle: TextStyleMode;
}

/**
 * The annotations once the text being typed is taken in. Used by « OK » and by
 * the save itself: a note still in its field used to vanish from the image.
 */
export function withPendingText(
  annotations: readonly Annotation[],
  pending: PendingTextState | null,
  ink: TextInkOptions,
): readonly Annotation[] {
  if (!pending) return annotations;
  const text = pending.value.trim();

  if (pending.editingId !== undefined) {
    return text === ''
      ? annotations.filter((item) => item.id !== pending.editingId)
      : annotations.map((item) =>
          item.id === pending.editingId ? patchAnnotation(item, { text }) : item,
        );
  }
  if (text === '') return annotations;
  return [
    ...annotations,
    {
      id: ink.id,
      kind: 'text',
      color: ink.color,
      width: ink.strokeWidth,
      x: pending.imgPoint.x,
      y: pending.imgPoint.y,
      text,
      fontSize: Math.max(18, Math.round(ink.strokeWidth * 4.2)),
      styleMode: ink.textStyle,
    },
  ];
}
