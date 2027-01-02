import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderHeader, sitePages, withHeader } from './site-header.mjs';

describe('the header of the website', () => {
  it('is the same on every page', () => {
    const pages = sitePages();
    expect(pages.length).toBeGreaterThan(10);
    for (const page of pages) {
      const html = readFileSync(page, 'utf8');
      expect(withHeader(html) === html, `${page}: run node scripts/site-header.mjs`).toBe(true);
    }
  });

  it('marks the page being read and its guide menu', () => {
    const header = renderHeader(
      '<html lang="fr"><link rel="alternate" hreflang="fr" href="https://clichestudio.dev/capturer-menu-ouvert">',
    );
    expect(header).toContain('<a href="/capturer-menu-ouvert" aria-current="page">');
    expect(header).toContain('class="menu here"');
    expect(header).toContain('<a href="/#lot">');
  });
});
