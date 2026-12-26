# Cliché Studio website

Static landing page, served by Cloudflare Workers static assets (free plan, no Worker script).
Live at https://clichestudio.dev. Every push to `main` redeploys it.

The address is written in `public/index.html` (`canonical`, `og:url`, `og:image`, JSON-LD), `confidentialite.html`, `nouveautes.html`, `robots.txt`, `sitemap.xml` and both root READMEs: change them together. The domain is attached to the Worker in the Cloudflare dashboard.

- `public/` is served as is: no build step, no dependency, no tracker, no cookie.
- `public/_headers` sets the CSP. The only outside host allowed is `api.github.com`, called when a visitor clicks a download button.
- Installers stay on GitHub Releases. `app.js` looks up the latest file on click, so nothing here changes when a version ships, unless an installer is renamed (see `FILES`).
- `public/tokens.css` (colours, « Cadre » backdrops) is generated from the application's sources by `node scripts/site-tokens.mjs`. Never edit it by hand: CI checks it.
- `public/en/` is the English site, typed by hand. Any change to a French page goes to its English twin in the same pull request. Both use the same section ids, so the language link opens the section being read. Texts written by scripts are chosen from `<html lang>`.
- `public/en/` is English all the way, pictures included: `public/img/` shows the app in French, `public/img/en/` the same pictures in English. A new picture is made in both.
- `public/nouveautes.html` and `public/en/whats-new.html` get their version lists from `scripts/changelog.mjs`.
- `/nouveautes` lists every version. `node scripts/changelog.mjs` writes the list from `src/changelog.json`, and CI checks it; only the text around the markers is typed by hand.
- Links to other sites open in a new tab, so the visitor keeps this one. Download buttons stay in place.
- `theme.js` holds the light and dark themes (the system's choice unless the visitor picks one). Each screenshot exists in both.
- `effects.js` holds the decoration (loupe, flash, paste, before/after, frame). The page must stay complete without it, and still when the system asks for less motion.
- Screenshots show the real interface with an invented shop. Never use a capture that holds real data.
- `/confidentialite` must describe what the site and the app really do. Update it in the same pull request as any change to either.

Preview locally: `npx wrangler dev` in this folder.
