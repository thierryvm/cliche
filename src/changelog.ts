/**
 * What changed, version by version, and which part of it to announce.
 *
 * # One file is written by hand
 *
 * `src/changelog.json` holds every sentence. This window, `CHANGELOG.md`, the
 * notes shown by the updater and the GitHub release page are all derived from
 * it: the first through this module, the other three through
 * `scripts/changelog.mjs`, which also refuses a version that has no entry.
 *
 * It is JSON and not TypeScript because that script has to read it too, before
 * anything is installed or compiled. The sentences are not in `strings.ts` for
 * a different reason: they are dated facts, not labels, and nobody re-words
 * what version 0.4.0 did.
 */

import english from './changelog.en.json';
import source from './changelog.json';
import { language } from './i18n/language';
import type { StringKey } from './strings';

/** What kind of change a line is, in the order the reader cares about. */
export type ChangeType = 'new' | 'improved' | 'fixed' | 'security';

export interface Change {
  readonly type: ChangeType;
  readonly text: string;
}

export interface Release {
  /** `x.y.z`, without a leading `v`. */
  readonly version: string;
  /** The day it was published, `YYYY-MM-DD`. */
  readonly date: string;
  readonly title: string;
  /** Most important first: `HIGHLIGHT_COUNT` of them are announced. */
  readonly changes: readonly Change[];
}

/**
 * How many lines of a version the « Quoi de neuf » window shows.
 *
 * `scripts/changelog.mjs` takes the same number for the notes the updater
 * shows before installing, so both say the same thing, and
 * `scripts/changelog.test.mjs` holds the two values together.
 */
export const HIGHLIGHT_COUNT = 4;

/** The label of each kind of change, in the catalogue. */
export const CHANGE_LABELS: Readonly<Record<ChangeType, StringKey>> = {
  new: 'changeNew',
  improved: 'changeImproved',
  fixed: 'changeFixed',
  security: 'changeSecurity',
};

/** The same versions in English: titles and sentences only, in the same order. */
const ENGLISH: Readonly<
  Record<string, { readonly title: string; readonly changes: readonly string[] }>
> = english;

function isChangeType(value: string): value is ChangeType {
  return value in CHANGE_LABELS;
}

/**
 * Every PUBLISHED version, newest first.
 *
 * The `unreleased` entry of the file is left out: it describes a version nobody
 * has installed, this one included.
 */
export const RELEASES: readonly Release[] = source.releases.flatMap((entry) => {
  if (entry.date === null) return [];
  const spoken = language() === 'en' ? ENGLISH[entry.version] : undefined;
  return [
    {
      version: entry.version,
      date: entry.date,
      title: spoken?.title ?? entry.title,
      changes: entry.changes.flatMap(({ type, text }, index) =>
        isChangeType(type) ? [{ type, text: spoken?.changes[index] ?? text }] : [],
      ),
    },
  ];
});

function parts(version: string): readonly number[] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return match === null ? null : match.slice(1).map(Number);
}

/**
 * Orders two versions the way `sort` expects, or `null` when one of them is not
 * a version. Compared number by number: as text, 0.10.0 comes before 0.9.0.
 */
export function compareVersions(a: string, b: string): number | null {
  const left = parts(a);
  const right = parts(b);
  if (left === null || right === null) return null;

  for (let index = 0; index < 3; index += 1) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/**
 * The versions to announce to somebody who now runs `current`, newest first.
 *
 * `lastSeen` is the version whose news they already dismissed. `null` means
 * they come from a version that did not keep track (0.6.7 or older): what they
 * had is unknown, so only the installed version is announced rather than a
 * history they may have lived through.
 *
 * Empty when there is nothing to say: same version, an older one put back, or
 * a development build that has no entry yet.
 */
export function releasesToAnnounce(
  releases: readonly Release[],
  current: string,
  lastSeen: string | null,
): readonly Release[] {
  const installed = releases.find((release) => release.version === current);
  if (installed === undefined) return [];
  if (lastSeen === null || compareVersions(current, lastSeen) === null) return [installed];

  return releases.filter(
    ({ version }) =>
      (compareVersions(version, lastSeen) ?? 0) > 0 &&
      (compareVersions(version, current) ?? 1) <= 0,
  );
}

const DATE_FORMAT = new Intl.DateTimeFormat(language() === 'en' ? 'en-US' : 'fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  // The file holds a day and not an instant. Read in the reader's own zone, it
  // would show the day before to anyone west of Greenwich.
  timeZone: 'UTC',
});

/** « 25 décembre 2026 ». */
export function formatReleaseDate(date: string): string {
  return DATE_FORMAT.format(new Date(`${date}T00:00:00Z`));
}
