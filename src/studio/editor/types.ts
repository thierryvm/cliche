import type { Annotation, HandleKind, Point2D } from '../annotations';

export interface PendingTextState {
  readonly editingId?: string;
  readonly imgPoint: Point2D;
  readonly stageX: number;
  readonly stageY: number;
  readonly value: string;
}

export interface PickedColorState {
  readonly hex: string;
  readonly rgb: string;
  readonly copied: boolean;
}

export type OcrBusyKind = 'ocr' | 'secrets' | null;

export interface EditorPanState {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly startScrollLeft: number;
  readonly startScrollTop: number;
}

export type EditorDragState =
  | { readonly mode: 'draw'; readonly start: Point2D }
  | { readonly mode: 'crop'; readonly start: Point2D }
  | {
      readonly mode: 'move';
      readonly id: string;
      readonly last: Point2D;
      readonly snapshot: readonly Annotation[];
      readonly moved: boolean;
    }
  | {
      readonly mode: 'resize';
      readonly id: string;
      readonly handle: HandleKind;
      readonly snapshot: readonly Annotation[];
      readonly moved: boolean;
    }
  | {
      readonly mode: 'erase';
      readonly snapshot: readonly Annotation[];
      readonly erasedAny: boolean;
    };
