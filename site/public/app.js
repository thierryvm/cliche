import { flash } from './effects.js';

const TEXT = {
  fr: {
    started: (version) => `C’est parti ! Version ${version}`,
    store: 'Installer depuis le Microsoft Store',
    clean: 'Plus rien ne dépasse. La capture est prête à coller.',
    begin: 'Trois secrets sont visibles. Tracez un cadre noir dessus.',
    left: (n) => (n === 1 ? 'Encore un secret visible.' : `Encore ${n} secrets visibles.`),
  },
  en: {
    started: (version) => `Here it comes! Version ${version}`,
    store: 'Install from the Microsoft Store',
    clean: 'Nothing shows any more. The capture is ready to paste.',
    begin: 'Three secrets are visible. Draw a black box over them.',
    left: (n) => (n === 1 ? 'One secret still visible.' : `${n} secrets still visible.`),
  },
}[document.documentElement.lang];

// Downloads -----------------------------------------------------------------
// GitHub is contacted only when somebody clicks: opening the page tells it nothing.
// Installer names carry the version, so the click asks which file is the latest.
// Every link already points to the releases page, which is where failures land.
const LATEST = 'https://api.github.com/repos/thierryvm/cliche/releases/latest';
const FILES = {
  windows: /_x64-setup\.exe$/,
  mac: /_aarch64\.dmg$/,
  deb: /_amd64\.deb$/,
  appimage: /_amd64\.AppImage$/,
};
const TRUSTED = 'https://github.com/thierryvm/cliche/releases/download/';

async function latestFile(os) {
  const answer = await fetch(LATEST, { signal: AbortSignal.timeout(5000), credentials: 'omit' });
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
  const release = await answer.json();
  const url = release.assets.find((asset) => FILES[os].test(asset.name))?.browser_download_url;
  if (!url?.startsWith(TRUSTED)) throw new Error(`No ${os} file in the latest release`);
  return { url, version: release.tag_name.replace(/^v/, '') };
}

// Says it on the button itself: browsers often show a download only in a corner.
function confirmStart(link, version) {
  if (!link.classList.contains('btn')) return;
  const label = link.textContent;
  link.style.minWidth = `${link.offsetWidth}px`;
  link.textContent = TEXT.started(version);
  setTimeout(() => { link.textContent = label; }, 3500);
}

const main = document.getElementById('main-dl');
if (main && /Windows NT/.test(navigator.userAgent)) {
  // A page cached before the Store button existed has no #store.
  main.href = document.getElementById('store')?.href ?? 'https://apps.microsoft.com/detail/9N5RH7TP0KRT';
  main.target = '_blank';
  main.rel = 'noopener';
  main.textContent = TEXT.store;
}

// The download section opens on the visitor's own computer. Phones keep Windows.
const own = /Macintosh/.test(navigator.userAgent) ? 'mac'
  : /Linux|X11/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent) ? 'linux' : null;
const choice = own && document.querySelector(`.tabs [value=${own}]`);
// A choice already made, or brought back by a reload, is the visitor's: leave it alone.
if (choice && document.querySelector('.tabs :checked')?.defaultChecked) choice.checked = true;

// A link to an answer opens it, from this page or from another one.
function openAnswer(hash) {
  if (hash !== '#empreintes' && hash !== '#avertissement') return;
  const answer = document.querySelector(hash);
  if (answer instanceof HTMLDetailsElement) answer.open = true;
}
openAnswer(location.hash);
addEventListener('hashchange', () => openAnswer(location.hash));
for (const link of document.querySelectorAll('a[href="#empreintes"], a[href="#avertissement"]')) {
  link.addEventListener('click', () => openAnswer(link.hash));
}

for (const link of document.querySelectorAll('[data-os]')) {
  link.addEventListener('click', async (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    if (link.getAttribute('aria-busy') === 'true') return;
    link.setAttribute('aria-busy', 'true');
    try {
      const { url, version } = await latestFile(link.dataset.os);
      location.href = url;
      confirmStart(link, version);
    } catch {
      location.href = link.href;
    } finally {
      link.removeAttribute('aria-busy');
    }
  });
}

// The page's own try-out: draw black bars over the invented secrets ---------
const sheet = document.getElementById('sheet');
if (sheet) {
  const status = document.getElementById('try-status');
  const secrets = [...sheet.querySelectorAll('[data-secret]')];
  let bars = [];
  let drawing = null;
  let clean = false;

  // Kept in ems so the bars stay on the text when the window is resized.
  const em = () => parseFloat(getComputedStyle(sheet).fontSize);
  const place = (bar) => {
    for (const side of ['left', 'top', 'width', 'height']) bar.el.style[side] = `${bar[side]}em`;
  };
  const addBar = (box, auto) => {
    const el = document.createElement('div');
    el.className = auto ? 'bar auto' : 'bar';
    sheet.append(el);
    const bar = { el, ...box };
    bars.push(bar);
    place(bar);
    return bar;
  };
  const boxOf = (secret) => {
    const s = secret.getBoundingClientRect();
    const o = sheet.getBoundingClientRect();
    const u = em();
    return { left: (s.left - o.left) / u, top: (s.top - o.top) / u, width: s.width / u, height: s.height / u };
  };
  const hidden = (secret) => {
    const box = boxOf(secret);
    const middle = box.top + box.height / 2;
    const over = bars
      .filter((b) => b.top < middle - 0.3 && b.top + b.height > middle + 0.3)
      .sort((a, b) => a.left - b.left);
    let reached = box.left + 0.25;
    for (const b of over) if (b.left <= reached) reached = Math.max(reached, b.left + b.width);
    return reached >= box.left + box.width - 0.25;
  };
  const tell = () => {
    const left = secrets.filter((secret) => !hidden(secret)).length;
    if (left === 0) {
      if (!clean) flash(sheet);
      status.textContent = TEXT.clean;
    }
    if (left > 0 && bars.length === 0) status.textContent = TEXT.begin;
    else if (left > 0) status.textContent = TEXT.left(left);
    clean = left === 0;
  };

  // The capture screen's cross-hair, with the size of the frame being drawn.
  const guide = (name) => {
    const el = document.createElement('div');
    el.className = name;
    el.hidden = true;
    sheet.append(el);
    return el;
  };
  const crossX = guide('cross x');
  const crossY = guide('cross y');
  const size = guide('size');
  const aim = (event) => {
    if (event.pointerType !== 'mouse') return;
    const o = sheet.getBoundingClientRect();
    const x = Math.min(Math.max(event.clientX - o.left, 0), o.width);
    const y = Math.min(Math.max(event.clientY - o.top, 0), o.height);
    crossX.hidden = crossY.hidden = false;
    size.hidden = !drawing;
    crossX.style.translate = `${x}px`;
    crossY.style.translate = `0 ${y}px`;
    if (!drawing) return;
    const box = drawing.bar.el.getBoundingClientRect();
    size.textContent = `${Math.round(box.width)} × ${Math.round(box.height)} px`;
    size.style.translate = `${Math.min(x + 12, o.width - size.offsetWidth - 6)}px ${Math.min(y + 14, o.height - 32)}px`;
  };
  sheet.addEventListener('pointerleave', () => { crossX.hidden = crossY.hidden = size.hidden = true; });

  const at = (event) => {
    const o = sheet.getBoundingClientRect();
    const u = em();
    const clamp = (value, max) => Math.min(Math.max(value, 0), max);
    return { x: clamp((event.clientX - o.left) / u, o.width / u), y: clamp((event.clientY - o.top) / u, o.height / u) };
  };
  sheet.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drawing) return;
    sheet.setPointerCapture(event.pointerId);
    const start = at(event);
    drawing = { start, bar: addBar({ left: start.x, top: start.y, width: 0, height: 0 }) };
  });
  sheet.addEventListener('pointermove', (event) => {
    if (!drawing) return;
    const { start, bar } = drawing;
    const now = at(event);
    // A flat stroke still covers a whole line, which a finger could not aim for.
    const height = Math.max(Math.abs(now.y - start.y), 1.5);
    bar.left = Math.min(start.x, now.x);
    bar.width = Math.abs(now.x - start.x);
    bar.top = height > 1.5 ? Math.min(start.y, now.y) : (start.y + now.y - height) / 2;
    bar.height = height;
    place(bar);
  });
  sheet.addEventListener('pointermove', aim); // after the bar has its new size
  const finish = (keep) => {
    if (!drawing) return;
    const { bar } = drawing;
    drawing = null;
    size.hidden = true;
    if (!keep || bar.width < 0.6) {
      bar.el.remove();
      bars = bars.filter((b) => b !== bar);
    }
    tell();
  };
  sheet.addEventListener('pointerup', () => finish(true));
  sheet.addEventListener('pointercancel', () => finish(false));

  document.getElementById('try-actions').hidden = false;
  document.getElementById('try-auto').addEventListener('click', () => {
    for (const secret of secrets.filter((s) => !hidden(s))) {
      const box = boxOf(secret);
      addBar({ left: box.left - 0.1, top: box.top, width: box.width + 0.25, height: box.height }, true);
    }
    tell();
  });
  document.getElementById('try-reset').addEventListener('click', () => {
    for (const bar of bars) bar.el.remove();
    bars = [];
    tell();
  });
  tell();
}
