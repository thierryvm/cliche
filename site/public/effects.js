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

// A loupe over the editor, whose section lists the tool -----------------------------------------------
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
for (const img of document.querySelectorAll('.tools .shot')) {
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
  keys.title = document.documentElement.lang === 'en' ? 'Paste again' : 'Refaire le collage';
  keys.append(...chat.querySelector('.keys').childNodes);
  chat.querySelector('.keys').replaceWith(keys);

  const paste = () => {
    chat.classList.remove('waiting');
    if (calm.matches) return;
    for (const key of keys.querySelectorAll('kbd')) {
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

// Before and after masking: a scan passes once, then the visitor holds it -------
const compare = document.getElementById('compare');
if (compare) {
  const cut = document.getElementById('cut');
  const set = (value) => compare.style.setProperty('--cut', `${value}%`);
  compare.querySelector('.before').hidden = false;
  cut.hidden = false;
  compare.classList.add('ready');
  set(cut.value);
  let touched = calm.matches;
  cut.addEventListener('input', () => { touched = true; set(cut.value); });
  const watch = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    watch.disconnect();
    if (touched) return;
    const start = performance.now();
    const scan = (now) => {
      if (touched) return;
      const t = Math.min((now - start) / 2200, 1);
      // All the way across, then back to the middle of the secrets.
      const at = t < 0.65 ? 100 * Math.sin((t / 0.65) * Math.PI / 2) : 100 - 60 * (1 - Math.cos(((t - 0.65) / 0.35) * Math.PI)) / 2;
      cut.value = at;
      set(at);
      if (t < 1) requestAnimationFrame(scan);
    };
    requestAnimationFrame(scan);
  }, { threshold: 0.5 });
  watch.observe(compare);
}

// The framed capture leans towards the pointer, and the light follows ----------
const stage = document.querySelector('.stage');
stage?.addEventListener('pointermove', (event) => {
  if (event.pointerType !== 'mouse' || calm.matches) return;
  const box = stage.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width;
  const y = (event.clientY - box.top) / box.height;
  stage.style.setProperty('--lx', `${x * 100}%`);
  stage.style.setProperty('--ly', `${y * 100}%`);
  stage.style.setProperty('--ry', `${(x - 0.5) * 9}deg`);
  stage.style.setProperty('--rx', `${(0.5 - y) * 9}deg`);
});
stage?.addEventListener('pointerleave', () => stage.removeAttribute('style'));
