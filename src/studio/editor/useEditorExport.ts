import { useCallback, useEffect, useState } from 'react';
import type { MutableRefObject, RefObject } from 'react';

import {
  computeBeautifiedDimensions,
  renderAnnotations,
  renderBeautifiedFrame,
} from '../annotations';
import type { Annotation, BeautifyOptions, CropBox, ToolKind } from '../annotations';
import { readTrayPngBytes, saveEditedItem } from '../api';
import type { TrayItem } from '../api';
import { printPngs } from '../print/print';
import { t } from '../../i18n/translate';

interface UseEditorExportParams {
  readonly item: TrayItem;
  readonly canvasRef: RefObject<HTMLCanvasElement | null>;
  readonly workCanvasRef: MutableRefObject<HTMLCanvasElement | null>;
  readonly annotations: readonly Annotation[];
  /** `annotations` plus the note still being typed, if any. */
  readonly annotationsToSave: readonly Annotation[];
  /** While secrets are being looked for: saving then would save without the masks. */
  readonly locked: boolean;
  readonly draft: Annotation | null;
  readonly selectedId: string | undefined;
  readonly cropBox: CropBox | null;
  readonly beautify: BeautifyOptions;
  readonly tool: ToolKind;
  readonly eraseHoverId: string | undefined;
  readonly onSaved: (updated: TrayItem, message: string) => void;
  readonly onError: (message: string | null) => void;
}

export function useEditorExport({
  item,
  canvasRef,
  workCanvasRef,
  annotations,
  annotationsToSave,
  locked,
  draft,
  selectedId,
  cropBox,
  beautify,
  tool,
  eraseHoverId,
  onSaved,
  onError,
}: UseEditorExportParams) {
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [saving, setSaving] = useState(false);

  // Load raw PNG bytes via binary IPC -> createImageBitmap (zero canvas tainting).
  useEffect(() => {
    let cancelled = false;
    let activeBitmap: ImageBitmap | null = null;
    onError(null);

    readTrayPngBytes(item.id)
      .then((bytes) => {
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        return createImageBitmap(new Blob([copy], { type: 'image/png' }));
      })
      .then((bmp) => {
        if (cancelled) {
          bmp.close();
          return;
        }
        activeBitmap = bmp;
        setBitmap(bmp);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          onError(error instanceof Error ? error.message : String(error));
        }
      });

    return () => {
      cancelled = true;
      activeBitmap?.close();
    };
  }, [item.id, item.revision, onError]);

  // Repaint canvas whenever image, annotations, draft, selection, crop, or Beautify changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !bitmap) return;

    const outDims = computeBeautifiedDimensions(bitmap.width, bitmap.height, beautify);
    if (canvas.width !== outDims.width || canvas.height !== outDims.height) {
      canvas.width = outDims.width;
      canvas.height = outDims.height;
    }

    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    const all = draft ? [...annotations, draft] : annotations;

    if (!beautify.enabled) {
      renderAnnotations(
        ctx,
        bitmap,
        bitmap.width,
        bitmap.height,
        all,
        selectedId,
        cropBox ?? undefined,
        tool === 'eraser' ? eraseHoverId : undefined,
      );
      return;
    }

    if (!workCanvasRef.current) {
      workCanvasRef.current = document.createElement('canvas');
    }
    const work = workCanvasRef.current;
    if (work.width !== bitmap.width || work.height !== bitmap.height) {
      work.width = bitmap.width;
      work.height = bitmap.height;
    }
    const workCtx = work.getContext('2d', { willReadFrequently: true });
    if (!workCtx) return;

    renderAnnotations(
      workCtx,
      bitmap,
      bitmap.width,
      bitmap.height,
      all,
      selectedId,
      cropBox ?? undefined,
      tool === 'eraser' ? eraseHoverId : undefined,
    );
    renderBeautifiedFrame(ctx, work, bitmap.width, bitmap.height, beautify);
  }, [
    bitmap,
    annotations,
    draft,
    selectedId,
    cropBox,
    beautify,
    tool,
    eraseHoverId,
    canvasRef,
    workCanvasRef,
  ]);

  const exportFlattenedPng = useCallback(async (): Promise<Uint8Array> => {
    if (!bitmap) {
      throw new Error(t('Image non chargée'));
    }

    const full = document.createElement('canvas');
    full.width = bitmap.width;
    full.height = bitmap.height;
    const fullCtx = full.getContext('2d', { willReadFrequently: true });
    if (!fullCtx) throw new Error('Contexte 2D indisponible');

    renderAnnotations(fullCtx, bitmap, bitmap.width, bitmap.height, annotationsToSave);

    let target: HTMLCanvasElement = full;
    if (cropBox && cropBox.w >= 16 && cropBox.h >= 16) {
      const cx = Math.max(0, Math.round(cropBox.x));
      const cy = Math.max(0, Math.round(cropBox.y));
      const cw = Math.max(16, Math.min(bitmap.width - cx, Math.round(cropBox.w)));
      const ch = Math.max(16, Math.min(bitmap.height - cy, Math.round(cropBox.h)));

      const cropped = document.createElement('canvas');
      cropped.width = cw;
      cropped.height = ch;
      const cropCtx = cropped.getContext('2d');
      if (!cropCtx) throw new Error(t('Contexte recadrage indisponible'));
      cropCtx.drawImage(full, cx, cy, cw, ch, 0, 0, cw, ch);
      target = cropped;
    }

    if (beautify.enabled) {
      const outDims = computeBeautifiedDimensions(target.width, target.height, beautify);
      const framed = document.createElement('canvas');
      framed.width = outDims.width;
      framed.height = outDims.height;
      const framedCtx = framed.getContext('2d');
      if (!framedCtx) throw new Error(t('Contexte du cadre indisponible'));
      renderBeautifiedFrame(framedCtx, target, target.width, target.height, beautify);
      target = framed;
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      target.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error(t('Encodage PNG impossible')));
      }, 'image/png');
    });

    return new Uint8Array(await blob.arrayBuffer());
  }, [bitmap, annotationsToSave, cropBox, beautify]);

  const handleSave = useCallback(
    async (asCopy: boolean, alsoCopy: boolean): Promise<boolean> => {
      if (saving || locked) return false;
      setSaving(true);
      try {
        const pngBytes = await exportFlattenedPng();
        const updated = await saveEditedItem(item.id, pngBytes, asCopy, alsoCopy);
        const msg = asCopy
          ? t('Copie annotée ajoutée ({size})', { size: `${updated.width}×${updated.height}` })
          : t('Image annotée enregistrée et copiée ({size})', { size: `${updated.width}×${updated.height}` });
        onSaved(updated, msg);
        return true;
      } catch (error: unknown) {
        onError(error instanceof Error ? error.message : String(error));
        return false;
      } finally {
        setSaving(false);
      }
    },
    [saving, locked, exportFlattenedPng, item.id, onSaved, onError],
  );

  /** Prints what is on screen, masks included, without saving it. */
  const handlePrint = useCallback(async (): Promise<void> => {
    // A mask still under the mouse is not in the export yet: the secret would be printed.
    if (!bitmap || saving || locked || draft !== null) return;
    try {
      await printPngs([exportFlattenedPng]);
    } catch (error: unknown) {
      onError(error instanceof Error ? error.message : String(error));
    }
  }, [bitmap, saving, locked, draft, exportFlattenedPng, onError]);

  return { bitmap, saving, handleSave, handlePrint };
}
