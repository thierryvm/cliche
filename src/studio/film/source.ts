import type { TrayItem } from '../api';

/** A GIF or a video: annotating it, or reading its text, would lose the movement. */
export function isFilm(item: TrayItem): boolean {
  return item.source === 'gif' || item.source === 'video';
}
