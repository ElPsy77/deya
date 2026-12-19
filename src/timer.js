// Обратный отсчёт. Каждый тик заново считает остаток от Date.now(),
// поэтому таймер не дрейфует, даже если вкладка «засыпала».
import { UNIT_WORDS, plural } from './time.js';

export function splitTime(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return {
    total,
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}

export function createCountdown(root, { target, onZero }) {
  const nums = {};
  const labels = {};
  root.querySelectorAll('[data-unit]').forEach((el) => (nums[el.dataset.unit] = el));
  root.querySelectorAll('[data-label]').forEach((el) => (labels[el.dataset.label] = el));
  const sr = root.querySelector('.cd-sr');
  const last = {};
  let timeoutId = 0;
  let finished = false;

  function renderUnit(unit, value) {
    const text = String(value).padStart(2, '0');
    if (last[unit] === text) return;
    last[unit] = text;
    const el = nums[unit];
    // Каждая цифра — отдельный span: фиксированная ширина и «рассыпание» в полночь
    el.replaceChildren(
      ...[...text].map((ch) => {
        const s = document.createElement('span');
        s.className = 'digit';
        s.textContent = ch;
        return s;
      }),
    );
    labels[unit].textContent = plural(value, UNIT_WORDS[unit]);
  }

  function render(t) {
    renderUnit('days', t.days);
    renderUnit('hours', t.hours);
    renderUnit('minutes', t.minutes);
    renderUnit('seconds', t.seconds);
    // Для скринридеров — раз в минуту, чтобы не тараторить
    if (t.seconds === 0 || !sr.textContent) {
      sr.textContent = `Осталось ${t.days} ${plural(t.days, UNIT_WORDS.days)}, ${t.hours} ${plural(t.hours, UNIT_WORDS.hours)}, ${t.minutes} ${plural(t.minutes, UNIT_WORDS.minutes)}`;
    }
  }

  function tick() {
    clearTimeout(timeoutId);
    if (finished) return;
    const left = target - Date.now();
    const t = splitTime(left);
    render(t);
    if (left <= 0) {
      finished = true;
      onZero();
      return;
    }
    // Следующий тик — ровно на границе следующей секунды
    timeoutId = setTimeout(tick, left % 1000 || 1000);
  }

  const onVisible = () => !document.hidden && tick();
  document.addEventListener('visibilitychange', onVisible);

  return {
    start: tick,
    stop() {
      finished = true;
      clearTimeout(timeoutId);
      document.removeEventListener('visibilitychange', onVisible);
    },
  };
}
