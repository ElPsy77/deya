// Мерцающее звёздное небо на canvas. Одно на весь сайт, за экранами.
import { motion } from './motion.js';

export function createSky(canvas) {
  const ctx = canvas.getContext('2d');
  let stars = [];
  let shooting = null;
  let nextShoot = 0;
  let raf = 0;
  let running = false;
  let w = 0;
  let h = 0;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const count = Math.round(Math.min(180, (w * h) / 5000));
    stars = Array.from({ length: count }, () => {
      const big = Math.random() < 0.08;
      return {
        x: Math.random() * w,
        // гуще у верхнего края, как настоящее небо над горизонтом
        y: Math.pow(Math.random(), 1.4) * h,
        r: big ? 1.2 + Math.random() * 0.9 : 0.35 + Math.random() * 0.8,
        base: 0.35 + Math.random() * 0.55,
        speed: 0.6 + Math.random() * 1.8,
        phase: Math.random() * Math.PI * 2,
        warm: Math.random() < 0.18,
      };
    });
    if (!running) draw(performance.now());
  }

  function draw(t) {
    ctx.clearRect(0, 0, w, h);
    const still = motion.reduced;
    for (const s of stars) {
      const tw = still ? 0.85 : 0.55 + 0.45 * Math.sin(s.phase + (t / 1000) * s.speed);
      ctx.globalAlpha = s.base * tw;
      ctx.fillStyle = s.warm ? '#FFD99A' : '#FFF6EA';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      if (s.r > 1.2) {
        ctx.globalAlpha = s.base * tw * 0.18;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Редкая падающая звезда
    if (!still) {
      if (!shooting && t > nextShoot) {
        shooting = {
          x: w * (0.2 + Math.random() * 0.7),
          y: h * Math.random() * 0.35,
          vx: -(4 + Math.random() * 3),
          vy: 2 + Math.random() * 1.5,
          life: 1,
        };
        nextShoot = t + 7000 + Math.random() * 9000;
      }
      if (shooting) {
        const s = shooting;
        const grad = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 14, s.y - s.vy * 14);
        grad.addColorStop(0, `rgba(255,246,234,${0.9 * s.life})`);
        grad.addColorStop(1, 'rgba(255,246,234,0)');
        ctx.globalAlpha = 1;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.vx * 14, s.y - s.vy * 14);
        ctx.stroke();
        // кадр рисуется раз в ~32 мс, поэтому шаг двойной
        s.x += s.vx * 2;
        s.y += s.vy * 2;
        s.life -= 0.03;
        if (s.life <= 0) shooting = null;
      }
    }
    ctx.globalAlpha = 1;
  }

  // Мерцанию хватает 30 кадров в секунду — вдвое меньше работы для телефона
  let lastDraw = 0;
  function loop(t) {
    if (t - lastDraw >= 32) {
      lastDraw = t;
      draw(t);
    }
    raf = requestAnimationFrame(loop);
  }

  function start() {
    if (running || motion.reduced) {
      draw(performance.now());
      return;
    }
    running = true;
    nextShoot = performance.now() + 3500;
    raf = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (running) {
        stop();
        canvas.dataset.paused = '1';
      }
    } else if (canvas.dataset.paused) {
      delete canvas.dataset.paused;
      start();
    }
  });
  motion.onChange(() => (motion.reduced ? (stop(), draw(0)) : start()));
  resize();

  return { start, stop };
}
