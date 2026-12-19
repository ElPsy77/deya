// Переключение экранов с плавным переходом (переход описан в CSS).

const listeners = new Map();
let current = null;

export function onScreen(name, fn) {
  if (!listeners.has(name)) listeners.set(name, []);
  listeners.get(name).push(fn);
}

export function showScreen(name) {
  if (current === name) return;
  const prev = current;
  current = name;
  document.querySelectorAll('.screen').forEach((el) => {
    const active = el.id === `screen-${name}`;
    el.classList.toggle('is-active', active);
    el.toggleAttribute('inert', !active);
    el.setAttribute('aria-hidden', String(!active));
  });
  document.body.dataset.screen = name;
  (listeners.get(name) || []).forEach((fn) => fn(prev));
}

export const currentScreen = () => current;
