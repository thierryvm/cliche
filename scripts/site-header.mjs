#!/usr/bin/env node
// Writes the same header on every page of the website: the page itself has no build step.
//
//   node scripts/site-header.mjs           rewrites the header of each page
//   node scripts/site-header.mjs --check   fails when a page carries another one
//
// The menu is a <details>, so it opens without any script. theme.js only adds
// the ways out: Escape, a click elsewhere, or the focus leaving it.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const site = join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'public');
const HEADER = /<header class="top">[\s\S]*?<\/header>/;

const TEXT = {
  fr: {
    nav: 'Navigation principale',
    home: 'Accueil',
    sections: { lot: 'Lot', masquer: 'Masquer', outils: 'Outils', questions: 'Questions' },
    news: ['/nouveautes', 'Nouveautés'],
    guides: 'Guides',
    menu: 'Menu',
    get: 'Télécharger',
    other: { code: 'en', name: 'English' },
    pages: [
      ['/masquer-mot-de-passe-capture', 'Cacher un mot de passe', 'Ce qui protège vraiment, et ce qu’on oublie.'],
      ['/coller-plusieurs-captures-ia', 'Coller plusieurs captures dans une IA', 'Un seul collage, même quand le site n’accepte qu’une image.'],
      ['/capture-page-entiere-defilante', 'Capturer une page entière', 'La page défile, l’image se recolle toute seule.'],
      ['/capturer-menu-ouvert', 'Capturer un menu ouvert', 'Sans qu’il se referme au moment du clic.'],
    ],
  },
  en: {
    nav: 'Main navigation',
    home: 'Home',
    sections: { lot: 'Batch', masquer: 'Hide', outils: 'Tools', questions: 'Questions' },
    news: ['/en/whats-new', 'What’s new'],
    guides: 'Guides',
    menu: 'Menu',
    get: 'Download',
    other: { code: 'fr', name: 'Français' },
    pages: [
      ['/en/hide-password-screenshot', 'Hide a password', 'What really protects you, and what people forget.'],
      ['/en/paste-multiple-screenshots-ai', 'Paste several screenshots into an AI', 'One paste, even when the site takes only one image.'],
      ['/en/full-page-scrolling-screenshot', 'Capture a full page', 'The page scrolls, the image joins itself.'],
      ['/en/screenshot-open-menu', 'Capture an open menu', 'Without it closing when you click.'],
    ],
  },
};

// One small drawing per guide, in the order of `pages`. Each moves when it is pointed at: style.css.
const art = (name, body) => `<svg class="art ${name}" viewBox="0 0 84 60" width="84" height="60" aria-hidden="true">${body}</svg>`;
const ART = [
  art('a-hide', '<path class="thin" d="M14 18h38M14 46h26"/><g class="soft"><circle cx="18" cy="32" r="3"/><circle cx="28" cy="32" r="3"/><circle cx="38" cy="32" r="3"/><circle cx="48" cy="32" r="3"/><circle cx="58" cy="32" r="3"/><circle cx="68" cy="32" r="3"/></g><rect class="solid move" x="12" y="25" width="60" height="14" rx="3"/>'),
  art('a-paste', '<rect class="sheet3 move" x="27" y="9" width="40" height="28" rx="4"/><rect class="sheet2 move" x="22" y="16" width="40" height="28" rx="4"/><rect class="solid" x="17" y="23" width="40" height="28" rx="4"/><path class="inner" d="m23 45 9-10 7 7 4-4 8 7"/>'),
  art('a-scroll', '<g class="move"><rect class="paper" x="26" y="6" width="32" height="92" rx="3"/><path class="thin" d="M32 16h20M32 24h13M32 32h20M32 40h16M32 48h20M32 56h10M32 64h20M32 72h15M32 80h20"/></g><path class="corner" d="M14 20v-9h9M61 11h9v9M70 40v9h-9M23 49h-9v-9"/>'),
  art('a-menu', '<rect class="solid" x="12" y="9" width="24" height="9" rx="3"/><rect class="paper" x="12" y="21" width="46" height="32" rx="4"/><rect class="soft move" x="15" y="24" width="40" height="8" rx="2"/><path class="thin" d="M20 28h22M20 37h28M20 46h18"/><path class="arrow move" d="M50 25v17l4.3-4 3 6.5 3.3-1.5-3-6.300 5.900-.4Z"/>'),
];

const THEME =
  '<button type="button" id="theme" hidden><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g class="only-light"><path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7Z"/></g><g class="only-dark"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></g></svg></button>';

/** The address of a page, from its own hreflang lines. The 404 page has none. */
function addresses(html) {
  const find = (lang) => html.match(new RegExp(`hreflang="${lang}" href="https://clichestudio\\.dev([^"]*)"`))?.[1];
  return { fr: find('fr'), en: find('en') };
}

export function renderHeader(html) {
  const lang = /<html[^>]* lang="en"/.test(html) ? 'en' : 'fr';
  const text = TEXT[lang];
  const own = addresses(html);
  const here = own[lang];
  const home = lang === 'en' ? '/en/' : '/';
  const base = here === home ? '' : home; // on the home page itself, sections need no reload
  const link = (href, label, extra = '') =>
    `<a href="${href}"${extra}${href === here ? ' aria-current="page"' : ''}>${label}</a>`;
  const section = (id) => link(`${base}#${id}`, text.sections[id]);
  const first = [link(home, text.home), section('lot'), section('masquer'), section('outils')];
  const last = [section('questions'), link(...text.news)];
  const inGuide = text.pages.some(([href]) => href === here);
  const tiles = text.pages.map(
    ([href, title, line], index) => `        <li>${link(href, `${ART[index]}<span><b>${title}</b>${line}</span>`)}</li>`,
  );
  const other = text.other;
  const switchTo = own[other.code]
    ? `\n    <a class="lang" href="${own[other.code]}" hreflang="${other.code}" lang="${other.code}" aria-label="${other.name}"><span>${other.name}</span><b>${other.code.toUpperCase()}</b></a>`
    : '';
  return `<header class="top">
  <a class="brand" href="${home}"><img src="/favicon.svg" alt="" width="34" height="34"><span>Cliché<i> Studio</i></span></a>
  <nav aria-label="${text.nav}">
    ${first.join('\n    ')}
    <details class="menu${inGuide ? ' here' : ''}">
      <summary><span class="wide">${text.guides}</span><span class="narrow">${text.menu}</span><svg class="wide" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="m2 4 4 4 4-4"/></svg><svg class="narrow" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M4 8h16"/><path d="M4 16h16"/></svg></summary>
      <div class="drop">
        <div class="pages">${[...first, ...last].join('')}</div>
        <p class="narrow">${text.guides}</p>
        <ul>
${tiles.join('\n')}
        </ul>
      </div>
    </details>
    ${last.join('\n    ')}${switchTo}
    ${THEME}
    <a class="nav-dl" href="${base}#telecharger">${text.get}</a>
  </nav>
</header>`;
}

export function withHeader(html) {
  if (!HEADER.test(html)) throw new Error('no <header class="top"> to replace');
  return html.replace(HEADER, () => renderHeader(html));
}

export const sitePages = () =>
  ['.', 'en'].flatMap((folder) =>
    readdirSync(join(site, folder))
      .filter((name) => name.endsWith('.html'))
      .map((name) => join(site, folder, name)),
  );

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const check = process.argv.includes('--check');
  let stale = 0;
  for (const file of sitePages()) {
    const html = readFileSync(file, 'utf8');
    const wanted = withHeader(html);
    if (wanted === html) continue;
    stale += 1;
    if (check) console.error(`${file}: the header is out of date`);
    else writeFileSync(file, wanted);
  }
  if (check && stale) {
    console.error('Run: node scripts/site-header.mjs');
    process.exit(1);
  }
  console.log(check ? 'Every page has the same header.' : `${stale} page(s) rewritten.`);
}
