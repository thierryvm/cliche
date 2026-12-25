import { useCallback, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

import { UI_STRINGS } from '../../strings';
import { commitHistory } from '../annotations';
import type { Annotation, EditorHistory } from '../annotations';
import { detectTraySecrets, ocrTrayItem } from '../api';
import type { OcrResult, SecretScanResult } from '../api';
import { uid } from './constants';
import { DEFAULT_BLUR_MODE, hiddenAreas } from './mask-safety';
import type { OcrBusyKind } from './types';
import { t } from '../../i18n/translate';

export const AUTO_SECRETS_WARNING =
  t('Relisez toujours l’image avant de partager : la détection automatique peut manquer des secrets.');

/** Masks are annotations until the editor saves: leaving before that shares the original. */
export const AUTO_SECRETS_UNSAVED =
  t('Masques pas encore enregistrés : terminez par « Enregistrer & Copier ».');

export function formatAutoSecretsStatus(scan: SecretScanResult): string {
  if (scan.boxes.length === 0) {
    return `Aucun secret détecté (${scan.wordsScanned} mots analysés · ${scan.engine}). ${AUTO_SECRETS_WARNING}`;
  }
  const kinds = Array.from(new Set(scan.boxes.map((b) => b.kind))).join(', ');
  return `${scan.boxes.length} secret${scan.boxes.length > 1 ? 's' : ''} masqué${scan.boxes.length > 1 ? 's' : ''} (${kinds} · Ctrl+Z pour annuler). ${AUTO_SECRETS_UNSAVED} ${AUTO_SECRETS_WARNING}`;
}

export function formatOcrStatus(res: OcrResult): string {
  const n = res.wordsUnderMasks;
  const kept =
    n === 0 ? '' : ` ${n} mot${n > 1 ? 's' : ''} sous vos masques, laissé${n > 1 ? 's' : ''} de côté.`;
  if (res.fullText.trim().length === 0) {
    return `Aucun texte reconnu dans cette vue (${res.engine}).${kept}`;
  }
  const preview =
    res.fullText.length > 90
      ? `${res.fullText.slice(0, 90).replace(/\s+/g, ' ')}…`
      : res.fullText.replace(/\s+/g, ' ');
  return `OCR ${UI_STRINGS.copied} (${res.words.length} mots · ${res.engine}) : « ${preview} ».${kept}`;
}

interface UseEditorOcrParams {
  readonly itemId: string;
  readonly annotations: readonly Annotation[];
  readonly color: string;
  readonly strokeWidth: number;
  readonly setHistory: Dispatch<SetStateAction<EditorHistory>>;
  readonly setStatusBanner: Dispatch<SetStateAction<string | null>>;
  readonly setLoadError: Dispatch<SetStateAction<string | null>>;
}

export function useEditorOcr({
  itemId,
  annotations,
  color,
  strokeWidth,
  setHistory,
  setStatusBanner,
  setLoadError,
}: UseEditorOcrParams) {
  const [ocrBusy, setOcrBusy] = useState<OcrBusyKind>(null);

  const handleAutoMaskSecrets = useCallback(async () => {
    setOcrBusy('secrets');
    setLoadError(null);
    try {
      const scan = await detectTraySecrets(itemId);
      if (scan.boxes.length > 0) {
        const added: Annotation[] = scan.boxes.map((box) => ({
          id: uid(),
          kind: 'blur',
          color,
          width: strokeWidth,
          x: box.x,
          y: box.y,
          w: Math.max(12, box.w),
          h: Math.max(12, box.h),
          blockSize: Math.max(12, strokeWidth * 3),
          // Never the mode of the mask tool: a detected secret is a secret.
          mode: DEFAULT_BLUR_MODE,
        }));
        setHistory((prev) => commitHistory(prev, [...prev.present, ...added]));
      }
      setStatusBanner(formatAutoSecretsStatus(scan));
    } catch (error: unknown) {
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      setOcrBusy(null);
    }
  }, [color, itemId, setHistory, setLoadError, setStatusBanner, strokeWidth]);

  const handleExtractOcr = useCallback(async () => {
    setOcrBusy('ocr');
    setLoadError(null);
    try {
      const res = await ocrTrayItem(itemId, true, hiddenAreas(annotations));
      setStatusBanner(formatOcrStatus(res));
    } catch (error: unknown) {
      setLoadError(error instanceof Error ? error.message : String(error));
    } finally {
      setOcrBusy(null);
    }
  }, [annotations, itemId, setLoadError, setStatusBanner]);

  return { ocrBusy, handleAutoMaskSecrets, handleExtractOcr };
}
