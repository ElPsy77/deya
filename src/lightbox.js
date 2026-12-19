// Просмотр фото на весь экран: листается свайпом (или стрелками),
// закрывается крестиком, тапом мимо фото, свайпом вниз или Esc.
import { motion } from './motion.js';

let root = null;
let track = null;
let counter = null;
let closeBtn = null;
let prevBtn = null;
let nextBtn = null;
let lastFocus = null;
let total = 0;

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

function current() {
  return Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
}

function updateCounter() {
  const i = current();
  counter.textContent = total > 1 ? `${i + 1} / ${total}` : '';
  prevBtn.disabled = i <= 0;
  nextBtn.disabled = i >= total - 1;
}

function goTo(i, smooth = true) {
  track.scrollTo({ left: i * track.clientWidth, behavior: smooth && !motion.reduced ? 'smooth' : 'auto' });
}

export function isLightboxOpen() {
  return Boolean(root && !root.hidden);
}

function close() {
  if (!isLightboxOpen()) return;
  root.classList.remove('is-open');
  const done = () => {
    root.hidden = true;
    track.replaceChildren();
    root.style.removeProperty('--drag');
    lastFocus?.focus?.({ preventScroll: true });
  };
  if (motion.reduced) done();
  else setTimeout(done, 220);
}

function build() {
  root = document.createElement('div');
  root.className = 'lightbox';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Просмотр фото');
  root.innerHTML = `
    <div class="lb-track"></div>
    <div class="lb-bar">
      <span class="lb-count" aria-live="polite"></span>
      <button class="lb-close" type="button" aria-label="Закрыть фото">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
      </button>
    </div>
    <button class="lb-nav lb-prev" type="button" aria-label="Предыдущее фото">←</button>
    <button class="lb-nav lb-next" type="button" aria-label="Следующее фото">→</button>`;
  document.body.appendChild(root);
  track = root.querySelector('.lb-track');
  counter = root.querySelector('.lb-count');
  closeBtn = root.querySelector('.lb-close');
  prevBtn = root.querySelector('.lb-prev');
  nextBtn = root.querySelector('.lb-next');

  closeBtn.addEventListener('click', close);
  prevBtn.addEventListener('click', () => goTo(current() - 1));
  nextBtn.addEventListener('click', () => goTo(current() + 1));
  track.addEventListener('scroll', () => requestAnimationFrame(updateCounter), { passive: true });
  // Тап по тёмному полю вокруг фото закрывает просмотр
  track.addEventListener('click', (e) => {
    if (!e.target.closest('img')) close();
  });

  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowRight') goTo(current() + 1);
    if (e.key === 'ArrowLeft') goTo(current() - 1);
    // Фокус не уходит из окна просмотра
    if (e.key === 'Tab') {
      const items = [...root.querySelectorAll('button:not(:disabled)')];
      const first = items[0];
      const lastItem = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        lastItem.focus();
      } else if (!e.shiftKey && document.activeElement === lastItem) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  // Свайп вниз — закрыть
  let y0 = 0;
  let x0 = 0;
  let dir = null;
  track.addEventListener('touchstart', (e) => {
    if (e.touches.length > 1) return;
    y0 = e.touches[0].clientY;
    x0 = e.touches[0].clientX;
    dir = null;
  }, { passive: true });
  track.addEventListener('touchmove', (e) => {
    if (e.touches.length > 1) return;
    const dy = e.touches[0].clientY - y0;
    const dx = e.touches[0].clientX - x0;
    if (!dir && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) dir = Math.abs(dy) > Math.abs(dx) ? 'v' : 'h';
    if (dir === 'v' && dy > 0) {
      e.preventDefault();
      root.classList.add('is-dragging');
      root.style.setProperty('--drag', `${dy}px`);
    }
  }, { passive: false });
  track.addEventListener('touchend', (e) => {
    root.classList.remove('is-dragging');
    const dy = e.changedTouches[0].clientY - y0;
    if (dir === 'v' && dy > 90) close();
    else root.style.removeProperty('--drag');
    dir = null;
  });
}

/**
 * @param {string[]} photos — пути к фото
 * @param {number} start — с какого открыть
 * @param {string} title — подпись для скринридеров
 */
export function openLightbox(photos, start = 0, title = '') {
  if (!root) build();
  total = photos.length;
  lastFocus = document.activeElement;
  track.innerHTML = photos
    .map(
      (src, i) => `
      <figure class="lb-slide">
        <img src="${esc(src)}" alt="${esc(title)}${total > 1 ? `, фото ${i + 1} из ${total}` : ''}" decoding="async" ${Math.abs(i - start) > 1 ? 'loading="lazy"' : ''} />
      </figure>`,
    )
    .join('');
  root.classList.toggle('is-single', total < 2);
  root.hidden = false;
  goTo(start, false);
  updateCounter();
  requestAnimationFrame(() => {
    goTo(start, false);
    root.classList.add('is-open');
    closeBtn.focus({ preventScroll: true });
  });
}
