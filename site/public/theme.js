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
