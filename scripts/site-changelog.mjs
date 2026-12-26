/**
 * The version lists of the website, in French (`/nouveautes`) and in English
 * (`/en/whats-new`), from `src/changelog.json` and `src/changelog.en.json`.
 * `scripts/changelog.mjs` writes and checks them: the rest of each page is typed
 * by hand, around the two markers.
 */

const START = '<!-- versions:start, written by scripts/changelog.mjs -->';
const END = '<!-- versions:end -->';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

export const LABELS = {
  fr: { new: 'Nouveau', improved: 'Amélioré', fixed: 'Corrigé', security: 'Sécurité' },
  en: { new: 'New', improved: 'Improved', fixed: 'Fixed', security: 'Security' },
};

/** Escaped, and with the French spaces that must not end a line. */
function toHtml(text) {
  return text
    .replace(/[&<>"]/g, (character) => ESCAPES[character])
    .replace(/« /g, '«\u00a0')
    .replace(/ ([»:?!;])/g, '\u00a0$1');
}

function longDate(date, language) {
  const locale = language === 'fr' ? 'fr-FR' : 'en-GB';
  const words = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' });
  return words.format(new Date(`${date}T00:00:00Z`)).replace(/^1 /, language === 'fr' ? '1er ' : '1 ');
}

/** The releases with their English texts; dates and types stay in the French file. */
export function translateReleases(releases, english) {
  return releases.map((release) => {
    const translated = english[release.version];
    if (translated?.changes.length !== release.changes.length) {
      throw new Error(`src/changelog.en.json does not match version ${release.version}`);
    }
    const changes = release.changes.map(({ type }, index) => ({ type, text: translated.changes[index] }));
    return { ...release, title: translated.title, changes };
  });
}

function renderRelease({ version, date, title, changes }, language) {
  const lines = changes.map(
    ({ type, text }) => `<li><b class="kind ${type}">${LABELS[language][type]}</b><span>${toHtml(text)}</span></li>`,
  );
  return [
    `<details id="v${version}">`,
    `<summary><h2>${version}</h2> <span>${toHtml(title)}</span> <time datetime="${date}">${longDate(date, language)}</time></summary>`,
    `<ul>\n${lines.join('\n')}\n</ul>`,
    '</details>',
  ].join('\n');
}

/** The page with its list replaced. Changes without a version number stay out. */
export function renderSitePage(page, releases, language) {
  const start = page.indexOf(START);
  const end = page.indexOf(END);
  if (start === -1 || end < start) throw new Error('a page of the website has lost its version markers');
  const list = releases
    .filter(({ date }) => date !== null)
    .map((release) => renderRelease(release, language));
  return `${page.slice(0, start + START.length)}\n${list.join('\n')}\n${page.slice(end)}`;
}
