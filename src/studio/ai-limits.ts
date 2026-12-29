import { t, tn } from '../i18n/translate';

/**
 * What Claude takes, the tightest of the assistants people paste into. Checked on
 * 2026-12-26: https://platform.claude.com/docs/en/build-with-claude/vision
 * (ChatGPT announces 20 MB per image). These limits move: the sentences below say
 * « peut refuser », and nothing is ever blocked.
 */
export const AI_MAX_SIDE_PX = 8000;
export const AI_MAX_BYTES = 10_000_000;
export const AI_MAX_IMAGES = 20;

interface Sized {
  readonly width: number;
  readonly height: number;
  readonly bytes: number;
  readonly source?: string;
}

export function isTooBigForAi(image: Sized): boolean {
  // A video is no image: what it risks is said apart.
  if (image.source === 'video') return false;
  return (
    image.width > AI_MAX_SIDE_PX || image.height > AI_MAX_SIDE_PX || image.bytes > AI_MAX_BYTES
  );
}

/** Said next to « Copier le lot », before the copy. `null` when all is well. */
export function describeAiRisk(batch: readonly Sized[]): string | null {
  const tooBig = batch.filter(isTooBigForAi).length;
  const parts: string[] = [];
  if (tooBig > 0) {
    parts.push(
      tn(
        tooBig,
        '{n} image de ce lot est trop grande : une IA peut la refuser. Claude s’arrête à 8 000 pixels de côté et 10 Mo. Recadrez-la, ou laissez-la hors du lot.',
        '{n} images de ce lot sont trop grandes : une IA peut les refuser. Claude s’arrête à 8 000 pixels de côté et 10 Mo. Recadrez-les, ou laissez-les hors du lot.',
      ),
    );
  }
  const videos = batch.filter((item) => item.source === 'video').length;
  if (videos > 0) {
    parts.push(
      t('Ce lot contient une vidéo : rien n’y est masqué, et Claude ne lit pas les vidéos. Prenez plutôt « Images pour IA » sur sa vignette.'),
    );
  }
  if (batch.length > AI_MAX_IMAGES) {
    parts.push(
      t('Ce lot compte {n} images : Claude en prend {max} par message. Copiez-le en plusieurs fois.', {
        n: batch.length,
        max: AI_MAX_IMAGES,
      }),
    );
  }
  return parts.length > 0 ? parts.join(' ') : null;
}
