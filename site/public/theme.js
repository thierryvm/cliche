// Loaded before the first paint, so a saved choice never flashes the other theme.
// Without one, the page follows the system. The choice stays in this browser.
const english = document.documentElement.lang === 'en';
const saved = (() => {
  try { return localStorage.getItem('theme'); } catch { return null; }
})();
if (saved === 'light' || saved === 'dark') document.documentElement.dataset.theme = saved;

addEventListener('DOMContentLoaded', () => {
  const button = document.getElementById('theme');
  if (!button) return;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => (document.documentElement.dataset.theme ?? (system.matches ? 'dark' : 'light')) === 'dark';
  const label = () => {
    const text = english
      ? `Switch to the ${isDark() ? 'light' : 'dark'} theme`
      : `Passer au thème ${isDark() ? 'clair' : 'sombre'}`;
    button.setAttribute('aria-label', text);
    button.title = text;
  };
  button.addEventListener('click', () => {
    const next = isDark() ? 'light' : 'dark';
    const apply = () => {
      document.documentElement.dataset.theme = next;
      label();
    };
    try { localStorage.setItem('theme', next); } catch { /* private window: this page only */ }
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply();
    const box = button.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    document.startViewTransition(apply).ready.then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] },
        { duration: 520, easing: 'cubic-bezier(.3, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' },
      );
    }).catch(() => { /* skipped by the browser: the theme has changed anyway */ });
  });
  system.addEventListener('change', label);
  button.hidden = false;
  label();
});

// The other language opens at the section being read: both pages use the same ids.
document.addEventListener('click', (event) => {
  const link = event.target.closest?.('.lang');
  if (!link) return;
  const read = [...document.querySelectorAll('section[id]')]
    .findLast((section) => section.getBoundingClientRect().top < innerHeight / 2 && section.getBoundingClientRect().bottom > 0);
  link.hash = read?.id ?? '';
});

// Back to the top: a shutter button whose ring fills as the page is read, and
// unwinds on the way up while the arrow takes off.
addEventListener('DOMContentLoaded', () => {
  const up = document.createElement('button');
  up.type = 'button';
  up.className = 'up';
  up.title = english ? 'Back to top' : 'Haut de page';
  up.setAttribute('aria-label', up.title);
  up.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>';
  up.addEventListener('click', () => {
    up.classList.remove('go');
    void up.offsetWidth; // restarts the animation on quick clicks
    up.classList.add('go');
    scrollTo({ top: 0 }); // smooth, unless the system asks for less motion: see style.css
    document.querySelector('.top .brand').focus({ preventScroll: true });
  });
  document.body.append(up);
  const update = () => {
    const length = document.documentElement.scrollHeight - innerHeight;
    up.classList.toggle('on', scrollY > innerHeight);
    up.style.setProperty('--read', `${length > 0 ? Math.min(scrollY / length, 1) * 360 : 0}deg`);
  };
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update);
  update();
});

// The menu opens by itself (a <details>). These are the ways out of it.
addEventListener('DOMContentLoaded', () => {
  const menu = document.querySelector('.menu');
  if (!menu) return;
  const summary = menu.querySelector('summary');
  const close = () => { menu.open = false; };
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !menu.open) return;
    close();
    summary.focus();
  });
  document.addEventListener('click', (event) => {
    if (!menu.contains(event.target) || event.target.closest('.drop a')) close();
  });
  menu.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !menu.contains(event.relatedTarget)) close();
  });
});
