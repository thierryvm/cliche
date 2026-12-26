import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { HIGHLIGHT_COUNT as APP_HIGHLIGHT_COUNT, RELEASES } from '../src/changelog.ts';
import {
  findProblems,
  HIGHLIGHT_COUNT,
  NOTES_LIMIT_BYTES,
  readChangelog,
  renderMarkdown,
  renderNotes,
} from './changelog.mjs';
import { renderSitePage, translateReleases } from './site-changelog.mjs';

const change = { type: 'new', text: 'Un changement.' };
const entry = (version, date, changes = [change]) => ({ version, date, title: 'Titre', changes });

describe('the real changelog', () => {
  const releases = readChangelog();

  it('reaches the application whole, except what is not published yet', () => {
    const published = releases.filter(({ date }) => date !== null);
    expect(RELEASES).toEqual(published);
  });

  it('announces as many lines in the app as in the update notes', () => {
    expect(APP_HIGHLIGHT_COUNT).toBe(HIGHLIGHT_COUNT);
  });

  it('knows where the updater cuts the notes', () => {
    const updater = readFileSync(new URL('../src-tauri/src/updater.rs', import.meta.url), 'utf8');
    expect(updater).toContain(`${NOTES_LIMIT_BYTES}`);
  });
});

describe('findProblems', () => {
  const good = [entry('unreleased', null), entry('0.10.0', '2026-12-25'), entry('0.9.0', '2026-12-25')];

  it('accepts a well-formed file', () => {
    expect(findProblems(good, '0.10.0')).toEqual([]);
  });

  it('refuses a version bump that has no entry', () => {
    expect(findProblems(good, '0.11.0')).toEqual([expect.stringContaining('0.11.0 has no entry')]);
  });

  it.each([
    ['wrong order', [entry('0.9.0', '2026-12-25'), entry('0.10.0', '2026-12-25')], 'not older'],
    ['listed twice', [entry('0.9.0', '2026-12-25'), entry('0.9.0', '2026-12-25')], 'not older'],
    ['dates crossed', [entry('0.9.0', '2026-12-24'), entry('0.8.0', '2026-12-25')], 'dated after'],
    ['impossible day', [entry('0.9.0', '2026-02-30')], 'real day'],
    ['day forgotten', [entry('0.9.0', '2027-01')], 'real day'],
    ['no date', [entry('0.9.0', null)], 'real day'],
    ['not a version', [entry('0.9', '2026-12-25')], 'not a version'],
    ['nothing listed', [entry('0.9.0', '2026-12-25', [])], 'no change'],
    ['unknown kind', [entry('0.9.0', '2026-12-25', [{ ...change, type: 'other' }])], 'unknown kind'],
    ['empty line', [entry('0.9.0', '2026-12-25', [{ ...change, text: ' ' }])], 'no text'],
    ['notes too long', [entry('0.9.0', '2026-12-25', [{ ...change, text: 'é'.repeat(500) }])], 'bytes'],
    ['unreleased below', [entry('0.9.0', '2026-12-25'), entry('unreleased', null)], 'first entry'],
  ])('refuses: %s', (_name, releases, reason) => {
    expect(findProblems(releases, '0.9.0').join('\n')).toContain(reason);
  });
});

describe('what is generated', () => {
  it('keeps the update notes to the announced lines, in plain text', () => {
    const changes = Array.from({ length: 6 }, (_, index) => ({ type: 'new', text: `Ligne ${index + 1}` }));
    expect(renderNotes(entry('0.9.0', '2026-12-25', changes))).toBe(
      'Titre\n\n• Ligne 1\n• Ligne 2\n• Ligne 3\n• Ligne 4',
    );
  });

  it('heads what is not published « À venir » and never with a version number', () => {
    const markdown = renderMarkdown([entry('unreleased', null), entry('0.9.0', '2026-12-25')]);
    expect(markdown).toContain('## À venir\n\n**Titre**\n\n- **Nouveau** · Un changement.');
    expect(markdown).toContain('## 0.9.0 · 2026-12-25');
    expect(markdown).not.toContain('## unreleased');
  });
});

describe('the list on the website', () => {
  const page = '<main><!-- versions:start, written by scripts/changelog.mjs -->old<!-- versions:end --></main>';

  it('replaces the list, leaves out what is not published, and escapes the text', () => {
    const risky = entry('0.9.0', '2026-12-01', [{ type: 'new', text: 'Un <script> « ici » & là' }]);
    const html = renderSitePage(page, [entry('unreleased', null), risky], 'fr');
    expect(html).toContain('Un &lt;script&gt; «\u00a0ici\u00a0» &amp; là');
    expect(html).toContain('<time datetime="2026-12-01">1er décembre 2026</time>');
    expect(html).not.toMatch(/unreleased|<script>|old/);
    expect(renderSitePage(html, [entry('unreleased', null), risky], 'fr')).toBe(html);
  });

  it('writes the English list from the translated texts, with the French dates and types', () => {
    const english = translateReleases([entry('0.9.0', '2026-12-01')], { '0.9.0': { title: 'Title', changes: ['A change.'] } });
    const html = renderSitePage(page, english, 'en');
    expect(html).toContain('<span>Title</span> <time datetime="2026-12-01">1 December 2026</time>');
    expect(html).toContain('<b class="kind new">New</b><span>A change.</span>');
  });

  it('refuses a version that is not translated', () => {
    expect(() => translateReleases([entry('0.9.0', '2026-12-01')], {})).toThrow('0.9.0');
  });

  it('refuses a page that lost its markers', () => {
    expect(() => renderSitePage('<main></main>', [], 'fr')).toThrow('markers');
  });
});
