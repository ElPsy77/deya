import '@fontsource-variable/unbounded';
import '@fontsource-variable/lora';
import '@fontsource-variable/lora/wght-italic.css';
import './style.css';

import config from './config.js';
import { zonedTimeToUtc, plural } from './time.js';
import { motion, wait } from './motion.js';
import { showScreen, onScreen } from './screens.js';
import { createSky } from './stars.js';
import { createCountdown } from './timer.js';
import { buildCake } from './cake.js';
import { BlowDetector, createAudioContextFromGesture, micSupported } from './blow.js';
import { typewrite } from './typewriter.js';
import { createMemoryMap } from './map.js';
import { setupMusic } from './music.js';
import { celebrate } from './confetti.js';

const $ = (sel, root = document) => root.querySelector(sel);
const name = config.recipientName;
const paragraphs = Array.isArray(config.message)
  ? config.message
  : String(config.message).split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);

const sky = createSky($('#sky'));
sky.start();
setupMusic($('.sound-toggle'), config.music);

// ─── Параметры для проверки ───────────────────────────────
const params = new URLSearchParams(location.search);
const testSeconds = parseInt(params.get('test'), 10);
const skip = params.get('skip');
const isTest = Number.isFinite(testSeconds) && testSeconds > 0;
// ?here=test — проверить точку «Мы здесь»: фото уходят в служебную папку и на сайте не видны
const hereTest = params.get('here') === 'test';
const target = isTest ? Date.now() + testSeconds * 1000 : zonedTimeToUtc(config.birthday, config.timezone);

// ─── Экран 1: таймер ──────────────────────────────────────
const timerScreen = $('#screen-timer');

async function midnight() {
  const countdown = $('.countdown', timerScreen);
  countdown.classList.add('is-zero');
  await wait(motion.reduced ? 200 : 650);

  // Цифры рассыпаются в разные стороны
  timerScreen.querySelectorAll('.digit, .cd-sep, .cd-label').forEach((el) => {
    const angle = Math.random() * Math.PI * 2;
    const dist = 120 + Math.random() * 260;
    el.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    el.style.setProperty('--dy', `${Math.sin(angle) * dist + 160}px`);
    el.style.setProperty('--rot', `${(Math.random() - 0.5) * 540}deg`);
    el.style.setProperty('--delay', `${Math.random() * 180}ms`);
  });
  timerScreen.classList.add('is-scattering');
  celebrate({ big: true });
  await wait(motion.reduced ? 600 : 1500);
  showScreen('cake');
}

// ─── Экран 2: торт ────────────────────────────────────────
const cakeScreen = $('#screen-cake');
let cake = null;
let detector = null;
let tapMode = false;
let finished = false;

function updateLit() {
  const ratio = cake.litCount() / cake.total;
  cakeScreen.style.setProperty('--lit', ratio.toFixed(3));
}

function setHint(text) {
  const hint = $('.cake-hint', cakeScreen);
  hint.hidden = !text;
  hint.textContent = text || '';
}

function setStatus(text) {
  $('.meter-status', cakeScreen).textContent = text;
}

function blowOut(c) {
  if (!cake.extinguish(c)) return;
  updateLit();
  const left = cake.litCount();
  if (left === 0) finishCake();
  else if (tapMode) setHint(`Ещё ${left} ${plural(left, ['свеча', 'свечи', 'свечей'])}`);
  else setStatus(`Ещё ${left} ${plural(left, ['свеча', 'свечи', 'свечей'])}. Дуй ещё!`);
}

function enableTapMode(reason) {
  tapMode = true;
  detector?.stop();
  cakeScreen.classList.add('tap-mode');
  $('.meter', cakeScreen).hidden = true;
  $('[data-action="blow"]', cakeScreen).hidden = true;
  $('[data-action="tap-mode"]', cakeScreen).hidden = true;
  cake.lit().forEach((c) => {
    c.hit.setAttribute('tabindex', '0');
    c.hit.setAttribute('role', 'button');
    c.hit.setAttribute('aria-label', `Задуть свечу ${c.index + 1}`);
  });
  setHint(reason ? `${reason} Нажимай на каждую свечу.` : 'Нажимай на каждую свечу.');
  cake.lit()[0]?.hit.focus({ preventScroll: true });
}

function initCake() {
  if (cake) return;
  cake = buildCake($('.cake', cakeScreen), config.candles);
  $('.cake-title', cakeScreen).textContent = `${name}, это тебе`;
  updateLit();

  // Режим без микрофона: тап гасит ближайшую к пальцу горящую свечу.
  // Так легко попасть и в задний ряд, который частично закрыт передним.
  const svg = $('.cake', cakeScreen);
  svg.addEventListener('click', (e) => {
    if (!tapMode || finished) return;
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    let best = null;
    let bestDist = 48; // в единицах viewBox
    for (const c of cake.lit()) {
      const dx = pt.x - c.x;
      const dy = Math.max(0, Math.abs(pt.y - (c.y - c.h / 2 - 10)) - c.h / 2 - 6);
      const dist = Math.hypot(dx, dy);
      if (dist < bestDist) {
        best = c;
        bestDist = dist;
      }
    }
    if (best) blowOut(best);
  });
  // С клавиатуры: Tab по свечам, Enter или пробел гасит
  cake.candles.forEach((c) => {
    c.hit.addEventListener('keydown', (e) => {
      if (!tapMode || finished || (e.key !== 'Enter' && e.key !== ' ')) return;
      e.preventDefault();
      blowOut(c);
      cake.lit()[0]?.hit.focus({ preventScroll: true });
    });
  });

  const blowBtn = $('[data-action="blow"]', cakeScreen);
  blowBtn.addEventListener('click', async () => {
    if (!micSupported()) {
      enableTapMode('Микрофон здесь недоступен.');
      return;
    }
    // AudioContext создаём и будим прямо в обработчике клика — так требует iOS Safari
    const ctx = createAudioContextFromGesture();
    if (!ctx) {
      enableTapMode('Этот браузер не умеет слушать микрофон.');
      return;
    }
    blowBtn.disabled = true;
    blowBtn.textContent = 'Разреши доступ к микрофону';

    const meter = $('.meter', cakeScreen);
    const fill = $('.meter-fill', cakeScreen);
    const track = $('.meter-track', cakeScreen);

    detector = new BlowDetector({
      onLevel(level, over) {
        fill.style.transform = `scaleX(${level.toFixed(3)})`;
        track.classList.toggle('is-over', over);
        track.setAttribute('aria-valuenow', String(Math.round(level * 100)));
      },
      onState(state) {
        meter.dataset.state = state;
        if (state === 'calibrating') setStatus('Секунду, слушаю тишину в комнате…');
        if (state === 'listening' && cake.litCount() === cake.total) setStatus('Теперь загадай желание и дуй прямо в микрофон');
        if (state === 'blowing' && cake.litCount() === cake.total) setStatus('Да, вот так, ещё немного!');
      },
      onBlow(strength) {
        if (finished) return;
        // За раз гаснет примерно четверть торта (сильнее дуешь — больше),
        // так что хватает 2–4 коротких выдохов или одного длинного
        let k = Math.ceil(cake.total / 6) + Math.round(strength * 2);
        // Одну-две «упрямые» свечи не оставляем — гаснут вместе с остальными
        if (cake.litCount() - k <= 1) k = cake.litCount();
        const lit = cake.lit().sort(() => Math.random() - 0.5).slice(0, k);
        lit.forEach((c, i) => setTimeout(() => blowOut(c), i * 90));
      },
    });

    try {
      await detector.start(ctx);
      blowBtn.hidden = true;
      meter.hidden = false;
    } catch (err) {
      console.warn('Микрофон недоступен:', err);
      detector.stop();
      blowBtn.disabled = false;
      const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
      enableTapMode(denied ? 'Доступ к микрофону не дан, ничего страшного.' : 'Микрофон не нашёлся.');
    }
  });

  $('[data-action="tap-mode"]', cakeScreen).addEventListener('click', () => enableTapMode());
}

async function finishCake() {
  if (finished) return;
  finished = true;
  detector?.stop();
  setHint('');
  const controls = $('.cake-controls', cakeScreen);
  controls.classList.add('is-done');

  await wait(motion.reduced ? 200 : 1100);
  cakeScreen.classList.add('lights-on');
  celebrate();
  controls.hidden = true;

  const greeting = $('.greeting', cakeScreen);
  $('.greeting-title', greeting).textContent = `С днём рождения, ${name}!`;
  // Полный текст сразу — для скринридеров; визуально печатается
  $('.greeting-text', greeting).replaceChildren(
    ...paragraphs.map((t) => Object.assign(document.createElement('p'), { textContent: t })),
  );
  greeting.hidden = false;
  requestAnimationFrame(() => {
    greeting.classList.add('is-visible');
    greeting.scrollIntoView({ behavior: motion.reduced ? 'auto' : 'smooth', block: 'start' });
  });

  await wait(motion.reduced ? 0 : 900);
  typewrite($('.greeting-typed', greeting), paragraphs, {
    onDone() {
      const next = $('.greeting-next', greeting);
      next.hidden = false;
      requestAnimationFrame(() => next.classList.add('is-visible'));
    },
  });
}

$('[data-action="to-map"]').addEventListener('click', () => showScreen('map'));

// ─── Экран 3: карта ───────────────────────────────────────
let memoryMap = null;

onScreen('timer', () => sky.start());
onScreen('cake', () => {
  sky.start();
  initCake();
});
onScreen('map', () => {
  detector?.stop();
  sky.stop();
  if (!memoryMap) {
    const here = hereTest
      ? {
          ...config.here,
          lat: Number.isFinite(config.here?.lat) ? config.here.lat : 43.2389,
          lng: Number.isFinite(config.here?.lng) ? config.here.lng : 76.9454,
          test: true,
        }
      : config.here;
    memoryMap = createMemoryMap($('#screen-map'), { ...config, here });
  }
  // Ждём начала перехода, чтобы Leaflet знал реальный размер контейнера
  requestAnimationFrame(() => memoryMap.activate());
});

window.addEventListener('pagehide', () => detector?.stop());

// ─── Старт ────────────────────────────────────────────────
if (skip === 'cake' || skip === 'map') {
  showScreen(skip);
} else if (!isTest && Date.now() >= target) {
  showScreen('cake');
} else {
  showScreen('timer');
  createCountdown(timerScreen, { target, onZero: midnight }).start();
}
