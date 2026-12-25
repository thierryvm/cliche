// Small effects borrowed from the application: viewfinder, flash, loupe, paste.
// The page is complete without this file, and none of it runs when the system
// asks for less motion.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const mouse = matchMedia('(hover: hover) and (pointer: fine)');

// The flash of a photo, on whatever was just clicked --------------------------
export function flash(el) {
  el.classList.remove('snap');
  void el.offsetWidth; // restarts the animation on quick clicks
  el.classList.add('snap');
}
document.addEventListener('animationend', (event) => {
  if (event.animationName === 'flash') event.target.classList.remove('snap');
});
document.addEventListener('click', (event) => {
  const target = event.target.closest('.btn, .nav-dl, .try-actions button');
  if (target) flash(target);
});

// A loupe over the screenshots -----------------------------------------------
const ZOOM = 2;
const loupe = document.createElement('div');
loupe.className = 'loupe';
loupe.hidden = true;
document.body.append(loupe);

function look(event) {
  if (event.pointerType !== 'mouse' || !mouse.matches) return;
  const img = event.currentTarget;
  const box = img.getBoundingClientRect();
  const x = event.clientX - box.left;
  const y = event.clientY - box.top;
  if (loupe.dataset.src !== img.currentSrc) {
    loupe.dataset.src = img.currentSrc;
    loupe.style.backgroundImage = `url("${img.currentSrc}")`;
  }
  loupe.hidden = false;
  const half = loupe.clientWidth / 2;
  loupe.style.backgroundSize = `${box.width * ZOOM}px ${box.height * ZOOM}px`;
  loupe.style.backgroundPosition = `${half - x * ZOOM}px ${half - y * ZOOM}px`;
  loupe.style.translate = `${event.clientX - half}px ${event.clientY - half}px`;
}
const putAway = () => { loupe.hidden = true; };
for (const img of document.querySelectorAll('.shot')) {
  img.addEventListener('pointermove', look);
  img.addEventListener('pointerleave', putAway);
}
addEventListener('scroll', putAway, { passive: true });

// Four captures, one paste ---------------------------------------------------
const chat = document.querySelector('.chat');
if (chat) {
  const thumbs = [...chat.querySelectorAll('.thumbs img')];
  const keys = document.createElement('button');
  keys.type = 'button';
  keys.className = 'keys';
  keys.title = 'Refaire le collage';
  keys.setAttribute('aria-label', 'Refaire le collage');
  keys.append(...chat.querySelector('.keys').childNodes);
  chat.querySelector('.keys').replaceWith(keys);

  const paste = () => {
    chat.classList.remove('waiting');
    if (calm.matches) return;
    for (const key of keys.children) {
      key.animate([{ translate: '0 0' }, { translate: '0 4px', filter: 'brightness(1.25)' }, { translate: '0 0' }], { duration: 260 });
    }
    const from = keys.getBoundingClientRect();
    thumbs.forEach((thumb, i) => {
      for (const running of thumb.getAnimations()) running.cancel();
      const to = thumb.getBoundingClientRect();
      const dx = from.left + from.width / 2 - to.left - to.width / 2;
      const dy = from.top - to.top - to.height / 2;
      thumb.animate(
        [
          { transform: `translate(${dx}px, ${dy}px) scale(.12) rotate(${8 - i * 5}deg)`, opacity: 0 },
          { opacity: 1, offset: 0.35 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 620, delay: 130 + i * 85, easing: 'cubic-bezier(.2, .9, .25, 1)', fill: 'backwards' },
      );
    });
  };
  keys.addEventListener('click', paste);

  let visible = false;
  let played = calm.matches || chat.getBoundingClientRect().top < innerHeight;
  if (!played) chat.classList.add('waiting');
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible || played) return;
    played = true;
    paste();
  }, { threshold: 0.6 }).observe(chat);

  // Visitors who try the real shortcut get the same answer. The clipboard is not read.
  addEventListener('keydown', (event) => {
    if (visible && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'v' && !event.repeat) paste();
  });
}
