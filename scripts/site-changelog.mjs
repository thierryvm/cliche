/**
 * The version list of the website's « Nouveautés » page, from the entries of
 * `src/changelog.json`. `scripts/changelog.mjs` writes and checks it: the rest
 * of the page is typed by hand, around the two markers.
 */

const START = '<!-- versions:start, written by scripts/changelog.mjs -->';
const END = '<!-- versions:end -->';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Escaped, and with the French spaces that must not end a line. */
function toHtml(text) {
  return text
    .replace(/[&<>"]/g, (character) => ESCAPES[character])
    .replace(/« /g, '«\u00a0')
    .replace(/ ([»:?!;])/g, '\u00a0$1');
}

function longDate(date) {
  const words = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });
  return words.format(new Date(`${date}T00:00:00Z`)).replace(/^1 /, '1er ');
}

function renderRelease({ version, date, title, changes }, labels) {
  const lines = changes.map(
    ({ type, text }) => `<li><b class="kind ${type}">${labels[type]}</b><span>${toHtml(text)}</span></li>`,
  );
  return [
    `<details id="v${version}">`,
    `<summary><h2>${version}</h2> <span>${toHtml(title)}</span> <time datetime="${date}">${longDate(date)}</time></summary>`,
    `<ul>\n${lines.join('\n')}\n</ul>`,
    '</details>',
  ].join('\n');
}

/** The page with its list replaced. Changes without a version number stay out. */
export function renderSitePage(page, releases, labels) {
  const start = page.indexOf(START);
  const end = page.indexOf(END);
  if (start === -1 || end < start) throw new Error('site/public/nouveautes.html has lost its markers');
  const list = releases
    .filter(({ date }) => date !== null)
    .map((release) => renderRelease(release, labels));
  return `${page.slice(0, start + START.length)}\n${list.join('\n')}\n${page.slice(end)}`;
}
