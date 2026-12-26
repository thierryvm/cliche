import { useCallback, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

import { commitHistory } from '../annotations';
import type { Annotation, EditorHistory } from '../annotations';
import { detectTraySecrets, ocrTrayItem } from '../api';
import type { OcrResult, SecretScanResult } from '../api';
import { uid } from './constants';
import { DEFAULT_BLUR_MODE, hiddenAreas } from './mask-safety';
import type { OcrBusyKind } from './types';
import { t, tn } from '../../i18n/translate';

export const AUTO_SECRETS_WARNING =
  t('Relisez toujours l’image avant de partager : la détection automatique peut manquer des secrets.');

/** Masks are annotations until the editor saves: leaving before that shares the original. */
export const AUTO_SECRETS_UNSAVED =
  t('Masques pas encore enregistrés : terminez par « Enregistrer & Copier ».');

export function formatAutoSecretsStatus(scan: SecretScanResult): string {
  if (scan.boxes.length === 0) {
    const none = tn(
      scan.wordsScanned,
      'Aucun secret détecté ({n} mot analysé · {engine}).',
      'Aucun secret détecté ({n} mots analysés · {engine}).',
      { engine: scan.engine },
    );
    return `${none} ${AUTO_SECRETS_WARNING}`;
  }
  const kinds = Array.from(new Set(scan.boxes.map((b) => b.kind))).join(', ');
  const masked = tn(
    scan.boxes.length,
    '{n} secret masqué ({kinds} · Ctrl+Z pour annuler).',
    '{n} secrets masqués ({kinds} · Ctrl+Z pour annuler).',
    { kinds },
  );
  return `${masked} ${AUTO_SECRETS_UNSAVED} ${AUTO_SECRETS_WARNING}`;
}

export function formatOcrStatus(res: OcrResult): string {
  const n = res.wordsUnderMasks;
  const kept =
    n === 0
      ? ''
      : ` ${tn(n, '{n} mot sous vos masques, laissé de côté.', '{n} mots sous vos masques, laissés de côté.')}`;
  if (res.fullText.trim().length === 0) {
    return t('Aucun texte reconnu dans cette vue ({engine}).', { engine: res.engine }) + kept;
  }
  const preview =
    res.fullText.length > 90
      ? `${res.fullText.slice(0, 90).replace(/\s+/g, ' ')}…`
      : res.fullText.replace(/\s+/g, ' ');
  const copied = tn(
    res.words.length,
    'OCR copié ({n} mot · {engine}) : « {preview} ».',
    'OCR copié ({n} mots · {engine}) : « {preview} ».',
    { engine: res.engine, preview },
  );
  return copied + kept;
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
