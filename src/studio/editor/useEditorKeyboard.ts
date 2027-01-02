import { useEffect } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';

import { commitHistory, redoHistory, undoHistory } from '../annotations';
import type { CropBox, EditorHistory, ToolKind } from '../annotations';
import { isPrintKey } from '../print/key';
import type { ToolMeta } from './constants';
import type { EditorPanState, PendingTextState } from './types';

interface UseEditorKeyboardParams {
  readonly pendingText: PendingTextState | null;
  readonly beautifyBarOpen: boolean;
  readonly cropBox: CropBox | null;
  readonly selectedId: string | undefined;
  readonly resolvedTools: readonly ToolMeta[];
  readonly panRef: MutableRefObject<EditorPanState | null>;
  readonly setHistory: Dispatch<SetStateAction<EditorHistory>>;
  readonly setZoom: Dispatch<SetStateAction<number | null>>;
  readonly setSpacePressed: Dispatch<SetStateAction<boolean>>;
  readonly setIsPanning: Dispatch<SetStateAction<boolean>>;
  readonly setBeautifyBarOpen: Dispatch<SetStateAction<boolean>>;
  readonly setCropBox: Dispatch<SetStateAction<CropBox | null>>;
  readonly setSelectedId: Dispatch<SetStateAction<string | undefined>>;
  readonly setTool: Dispatch<SetStateAction<ToolKind>>;
  readonly onZoomStep: (direction: 1 | -1) => void;
  readonly onSave: (asCopy: boolean, alsoCopy: boolean) => Promise<boolean>;
  readonly onPrint: () => Promise<void>;
  readonly onClose: () => void;
}

export function useEditorKeyboard({
  pendingText,
  beautifyBarOpen,
  cropBox,
  selectedId,
  resolvedTools,
  panRef,
  setHistory,
  setZoom,
  setSpacePressed,
  setIsPanning,
  setBeautifyBarOpen,
  setCropBox,
  setSelectedId,
  setTool,
  onZoomStep,
  onSave,
  onPrint,
  onClose,
}: UseEditorKeyboardParams) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Before the text fields: a note still being typed is printed too.
      if (isPrintKey(event)) {
        if (!event.repeat) void onPrint();
        return;
      }
      if (pendingText) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (event.ctrlKey || event.metaKey) {
        const lower = event.key.toLowerCase();
        if (lower === 'z' && !event.shiftKey) {
          event.preventDefault();
          setHistory((prev) => undoHistory(prev));
          return;
        }
        if (lower === 'y' || (lower === 'z' && event.shiftKey)) {
          event.preventDefault();
          setHistory((prev) => redoHistory(prev));
          return;
        }
        // Ctrl+C on a masked image has to give the masked image: left alone, the
        // clipboard still held the capture as it was taken, secrets included.
        const copiesText = (window.getSelection()?.toString() ?? '') !== '';
        if (lower === 's' || event.key === 'Enter' || (lower === 'c' && !copiesText)) {
          event.preventDefault();
          void onSave(false, true);
          return;
        }
        if (event.key === '+' || event.key === '=') {
          event.preventDefault();
          onZoomStep(1);
          return;
        }
        if (event.key === '-') {
          event.preventDefault();
          onZoomStep(-1);
          return;
        }
        if (event.key === '0') {
          event.preventDefault();
          setZoom(null);
          return;
        }
        return;
      }

      if (event.code === 'Space') {
        const el = event.target instanceof HTMLElement ? event.target : null;
        if (el?.closest('button, a, input, textarea, select, [role="button"]')) {
          return;
        }
        event.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (event.key === '+' || event.key === '=') {
        onZoomStep(1);
        return;
      }
      if (event.key === '-') {
        onZoomStep(-1);
        return;
      }
      if (event.key === '0') {
        setZoom(null);
        return;
      }

      if (event.key === 'Escape') {
        if (beautifyBarOpen) {
          setBeautifyBarOpen(false);
        } else if (cropBox) {
          setCropBox(null);
        } else if (selectedId) {
          setSelectedId(undefined);
        } else {
          onClose();
        }
        return;
      }

      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
        event.preventDefault();
        setHistory((prev) =>
          commitHistory(
            prev,
            prev.present.filter((ann) => ann.id !== selectedId),
          ),
        );
        setSelectedId(undefined);
        return;
      }

      const upper = event.key.toUpperCase();
      const matched = resolvedTools.find((t) => t.keyHint === upper);
      if (matched) {
        setTool(matched.kind);
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        setSpacePressed(false);
      }
    };
    const onBlur = () => {
      setSpacePressed(false);
      panRef.current = null;
      setIsPanning(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    pendingText,
    beautifyBarOpen,
    cropBox,
    selectedId,
    resolvedTools,
    panRef,
    setHistory,
    setZoom,
    setSpacePressed,
    setIsPanning,
    setBeautifyBarOpen,
    setCropBox,
    setSelectedId,
    setTool,
    onZoomStep,
    onSave,
    onPrint,
    onClose,
  ]);
}
