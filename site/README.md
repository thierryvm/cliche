# Cliché Studio website

Static landing page, served by Cloudflare Workers static assets (free plan, no Worker script).

- `public/` is served as is: no build step, no dependency, no tracker, no cookie.
- `public/_headers` sets the CSP. The only outside host allowed is `api.github.com`, called when a visitor clicks a download button.
- Installers stay on GitHub Releases. `app.js` looks up the latest file on click, so nothing here changes when a version ships, unless an installer is renamed (see `FILES`).
- Screenshots show the real interface with an invented shop. Never use a capture that holds real data.
- `/confidentialite` must describe what the site and the app really do. Update it in the same pull request as any change to either.

Preview locally: `npx wrangler dev` in this folder.
