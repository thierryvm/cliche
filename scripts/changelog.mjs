#!/usr/bin/env node
/**
 * Turns `src/changelog.json` into everything that is read outside the app, and
 * refuses a version that has nothing to say.
 *
 * The application imports the JSON directly (`src/changelog.ts`). The four
 * other readers go through this script, so no sentence is ever typed twice:
 *
 *   node scripts/changelog.mjs                    writes CHANGELOG.md and the website's lists
 *   node scripts/changelog.mjs --check            the gate: content, version, written files
 *   node scripts/changelog.mjs --notes 0.6.7      plain text, for latest.json
 *   node scripts/changelog.mjs --section 0.6.7    Markdown, for the GitHub release
 *
 * No dependency, like its neighbours: the release workflow runs it, and the
 * gate runs before anything is compiled.
 */

import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { LABELS as SITE_LABELS, renderSitePage, translateReleases } from './site-changelog.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(root, 'src', 'changelog.json');
const MARKDOWN = join(root, 'CHANGELOG.md');
const ENGLISH = join(root, 'src', 'changelog.en.json');
const SITE_PAGES = { fr: 'site/public/nouveautes.html', en: 'site/public/en/whats-new.html' };

/** The entry that collects changes until a version number is chosen. */
const UNRELEASED = 'unreleased';

/** Same value as `HIGHLIGHT_COUNT` in `src/changelog.ts`; a test compares them. */
export const HIGHLIGHT_COUNT = 4;

/**
 * Where the updater cuts the notes: `summarize_release_notes` in
 * `src-tauri/src/updater.rs`. Past it, the last sentence shown stops mid-word.
 */
export const NOTES_LIMIT_BYTES = 900;

const LABELS = SITE_LABELS.fr;

const INTRO = `# Changelog

<!-- Generated from src/changelog.json by scripts/changelog.mjs. Edit the JSON, then run: node scripts/changelog.mjs -->

*Everything that changed in Cliché Studio, version by version, in French. In English: https://clichestudio.dev/en/whats-new*

Tout ce qui a changé dans Cliché Studio, de la version la plus récente à la plus ancienne.
L'application montre la même liste dans **Aide → Nouveautés**.

Les numéros 0.2.0 et 0.5.4 n'ont jamais été publiés.
`;

export function readChangelog() {
  return JSON.parse(readFileSync(SOURCE, 'utf8')).releases;
}

function isRealDay(date) {
  const parsed = new Date(`${date}T00:00:00Z`);
  // Compared whole: `new Date` accepts "2027-01" and rolls 30 February over.
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function isOlder(version, than) {
  const [left, right] = [version, than].map((text) => text.split('.').map(Number));
  const index = left.findIndex((part, position) => part !== right[position]);
  return index !== -1 && left[index] < right[index];
}

/** Every reason the file cannot be published, in words. Empty when it can. */
export function findProblems(releases, currentVersion) {
  const problems = [];

  releases.forEach((release, index) => {
    const name = release.version;
    if (name === UNRELEASED) {
      if (index !== 0) problems.push(`"${UNRELEASED}" must be the first entry`);
      if (release.date !== null) problems.push(`"${UNRELEASED}" must have a null date`);
    } else {
      if (!/^\d+\.\d+\.\d+$/.test(name)) problems.push(`"${name}" is not a version (x.y.z)`);
      if (typeof release.date !== 'string' || !isRealDay(release.date)) {
        problems.push(`${name}: the date must be a real day, YYYY-MM-DD`);
      }
      const newer = releases[index - 1];
      if (newer && newer.version !== UNRELEASED) {
        if (!isOlder(name, newer.version)) {
          problems.push(`${name} is listed under ${newer.version}, but is not older`);
        }
        if (release.date > newer.date) {
          problems.push(`${name} is dated after ${newer.version}, which came later`);
        }
      }
    }

    if (!release.title?.trim()) problems.push(`${name}: the title is empty`);
    if (!release.changes?.length) problems.push(`${name}: no change is listed`);
    for (const { type, text } of release.changes ?? []) {
      if (!Object.hasOwn(LABELS, type)) problems.push(`${name}: unknown kind of change "${type}"`);
      if (!text?.trim()) problems.push(`${name}: a change has no text`);
    }

    const size = Buffer.byteLength(renderNotes(release), 'utf8');
    if (size > NOTES_LIMIT_BYTES) {
      problems.push(
        `${name}: the update notes weigh ${size} bytes and are cut at ${NOTES_LIMIT_BYTES}; ` +
          `shorten the title or the first ${HIGHLIGHT_COUNT} changes`,
      );
    }
  });

  if (!releases.some(({ version }) => version === currentVersion)) {
    problems.push(
      `version ${currentVersion} has no entry: give the "${UNRELEASED}" entry its number and date`,
    );
  }
  return problems;
}

/** What the updater shows before installing. Plain text: it is not rendered. */
export function renderNotes(release) {
  const lines = (release.changes ?? []).slice(0, HIGHLIGHT_COUNT).map(({ text }) => `• ${text}`);
  return [release.title, '', ...lines].join('\n');
}

/** One version in Markdown, without its number: the caller owns the heading. */
export function renderSection(release) {
  const lines = release.changes.map(({ type, text }) => `- **${LABELS[type]}** · ${text}`);
  return [`**${release.title}**`, '', ...lines].join('\n');
}

export function renderMarkdown(releases) {
  const sections = releases.map((release) => {
    const heading =
      release.version === UNRELEASED ? 'À venir' : `${release.version} · ${release.date}`;
    return `## ${heading}\n\n${renderSection(release)}\n`;
  });
  return [INTRO, ...sections].join('\n');
}

function findRelease(releases, version) {
  const wanted = version?.replace(/^[vV]/, '');
  const release = releases.find((entry) => entry.version === wanted);
  if (!release) throw new Error(`src/changelog.json has no entry for version "${version}"`);
  return release;
}

function runCli([command, version]) {
  const releases = readChangelog();

  if (command === '--notes') {
    console.log(renderNotes(findRelease(releases, version)));
    return;
  }
  if (command === '--section') {
    console.log(renderSection(findRelease(releases, version)));
    return;
  }

  const current = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
  const problems = findProblems(releases, current);
  if (problems.length > 0) throw new Error(problems.join('\n      '));

  const markdown = renderMarkdown(releases);
  const english = translateReleases(releases, JSON.parse(readFileSync(ENGLISH, 'utf8')));
  const pages = Object.entries(SITE_PAGES).map(([language, path]) => {
    const current = readFileSync(join(root, path), 'utf8');
    return { path, current, written: renderSitePage(current, language === 'fr' ? releases : english, language) };
  });
  if (command === undefined) {
    writeFileSync(MARKDOWN, markdown, 'utf8');
    for (const { path, written } of pages) writeFileSync(join(root, path), written, 'utf8');
    console.log(`CHANGELOG.md and the website's two lists written: ${releases.length} entries.`);
    return;
  }
  if (command !== '--check') throw new Error(`unknown option "${command}"`);

  if (readFileSync(MARKDOWN, 'utf8') !== markdown) {
    throw new Error('CHANGELOG.md is out of date. Run: node scripts/changelog.mjs');
  }
  const stale = pages.find(({ current, written }) => current !== written);
  if (stale) throw new Error(`${stale.path} is out of date. Run: node scripts/changelog.mjs`);
  console.log(`OK: ${releases.length} changelog entries, ${current} among them, written files in step.`);
}

// `realpathSync` because Node resolves links in `import.meta.url`: started through
// one, the comparison would fail and the gate would pass without checking.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    runCli(process.argv.slice(2));
  } catch (error) {
    console.error(`FAIL: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
}
