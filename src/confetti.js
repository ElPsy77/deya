import confettiLib from 'canvas-confetti';
import { motion } from './motion.js';

// Свой холст + useWorker: частицы считаются в отдельном потоке (OffscreenCanvas),
// поэтому салют не мешает анимациям торта и печатной машинке.
let instance = null;
function confetti(opts) {
  if (!instance) {
    const canvas = document.createElement('canvas');
    canvas.id = 'confetti';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    instance = confettiLib.create(canvas, { resize: true, useWorker: true });
  }
  return instance(opts);
}

const COLORS = ['#FFC65C', '#F58AAE', '#FFF3E3', '#9FD8CB', '#C9A7FF'];

/** Залп с двух сторон экрана */
export function celebrate({ big = false } = {}) {
  if (motion.reduced) {
    // Один небольшой неподвижный «привет» вместо салюта
    confetti({ particleCount: 40, spread: 70, startVelocity: 18, gravity: 1.4, ticks: 90, origin: { y: 0.6 }, colors: COLORS });
    return;
  }
  const base = { colors: COLORS, ticks: 260, gravity: 0.9, scalar: 1.05 };
  confetti({ ...base, particleCount: big ? 130 : 80, angle: 60, spread: 70, origin: { x: 0, y: 0.75 } });
  confetti({ ...base, particleCount: big ? 130 : 80, angle: 120, spread: 70, origin: { x: 1, y: 0.75 } });
  setTimeout(() => {
    confetti({ ...base, particleCount: big ? 160 : 90, spread: 110, startVelocity: 42, origin: { x: 0.5, y: 0.45 } });
  }, 280);
}
