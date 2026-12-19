// Торт целиком рисуется в SVG: ярусы, глазурь с подтёками, свечи.
// Количество и раскладка свечей зависят от config.candles.

const NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, parent) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (parent) parent.appendChild(node);
  return node;
}

// Детерминированный «рандом», чтобы торт всегда выглядел одинаково
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const r1 = (n) => Math.round(n * 10) / 10;

function defs(svg) {
  const d = el('defs', {}, svg);

  const grad = (id, stops, attrs = {}, type = 'linearGradient') => {
    const g = el(type, { id, ...attrs }, d);
    stops.forEach(([offset, color, opacity = 1]) =>
      el('stop', { offset, 'stop-color': color, 'stop-opacity': opacity }, g),
    );
  };

  // Боковые стороны ярусов: тень по краям даёт объём цилиндра
  grad('tier-bottom', [
    ['0', '#B9507A'],
    ['0.22', '#E9789E'],
    ['0.55', '#F49AB7'],
    ['0.85', '#D9658C'],
    ['1', '#A9466E'],
  ], { x1: 0, x2: 1, y1: 0, y2: 0 });
  grad('tier-top', [
    ['0', '#D9A86A'],
    ['0.25', '#FFE1B0'],
    ['0.55', '#FFEFD2'],
    ['0.85', '#F4CF94'],
    ['1', '#CC9A5C'],
  ], { x1: 0, x2: 1, y1: 0, y2: 0 });
  grad('plate', [
    ['0', '#5B4F8C'],
    ['0.6', '#3A3268'],
    ['1', '#2A2350'],
  ], { cx: '50%', cy: '35%', r: '70%' }, 'radialGradient');
  grad('candle-shade', [
    ['0', '#000', 0.28],
    ['0.35', '#fff', 0.18],
    ['1', '#000', 0.3],
  ], { x1: 0, x2: 1, y1: 0, y2: 0 });
  grad('flame-grad', [
    ['0', '#FFFBEA'],
    ['0.45', '#FFD36B'],
    ['0.8', '#FF9A3C'],
    ['1', '#FF6A3D', 0.9],
  ], { cx: '50%', cy: '85%', r: '85%', fx: '50%', fy: '90%' }, 'radialGradient');
  grad('halo', [
    ['0', '#FFC65C', 0.55],
    ['0.5', '#FFB347', 0.16],
    ['1', '#FFB347', 0],
  ], {}, 'radialGradient');

  // Полоски на свечах
  const pat = el('pattern', {
    id: 'candle-stripes',
    width: 8,
    height: 8,
    patternUnits: 'userSpaceOnUse',
    patternTransform: 'rotate(35)',
  }, d);
  el('rect', { width: 8, height: 8, fill: '#FFF3E3' }, pat);
  el('rect', { width: 3.2, height: 8, fill: '#F58AAE' }, pat);

  const blur = el('filter', { id: 'soft', x: '-20%', y: '-50%', width: '140%', height: '200%' }, d);
  el('feGaussianBlur', { stdDeviation: 5 }, blur);
}

function tier(svg, { cx, rx, ry, top, bottom, body, frost, frostLight, drips, seed }) {
  const x1 = cx - rx;
  const x2 = cx + rx;
  const g = el('g', { class: 'tier' }, svg);

  // Боковина цилиндра
  el('path', {
    d: `M ${x1} ${top} L ${x1} ${bottom} A ${rx} ${ry} 0 0 0 ${x2} ${bottom} L ${x2} ${top} Z`,
    fill: body,
  }, g);

  // Глазурь: верхний эллипс + подтёки по переднему краю
  const edge = (x) => top + ry * Math.sqrt(Math.max(0, 1 - ((x - cx) / rx) ** 2));
  const base = 5;
  const walk = (from, to) => {
    let s = '';
    for (let x = from + 5; x < to; x += 5) s += ` L ${r1(x)} ${r1(edge(x) + base)}`;
    return s + ` L ${r1(to)} ${r1(edge(to) + base)}`;
  };

  const rand = seeded(seed);
  let d = `M ${x1} ${top}`;
  let x = x1;
  drips.forEach(([c, w, len]) => {
    const xc = x1 + c * (x2 - x1);
    const a = xc - w / 2;
    const b = xc + w / 2;
    d += walk(x, a);
    const ya = edge(a) + base;
    const yb = edge(b) + base;
    const L = len * (0.85 + rand() * 0.3);
    d += ` C ${r1(a)} ${r1(ya + L)} ${r1(b)} ${r1(yb + L)} ${r1(b)} ${r1(yb)}`;
    x = b;
  });
  d += walk(x, x2) + ` L ${x2} ${top} A ${rx} ${ry} 0 0 0 ${x1} ${top} Z`;
  el('path', { d, fill: frost }, g);

  // Блик на глазури
  el('ellipse', { cx, cy: top - ry * 0.12, rx: rx * 0.82, ry: ry * 0.62, fill: frostLight, opacity: 0.55 }, g);
  return { g, x1, x2, edge };
}

function layoutCandles(n, { cx, cy, rx, ry }) {
  // Свечи равномерно идут слева направо, а ряды чередуются «ёлочкой»:
  // так задний ряд виден в просветах переднего.
  const rowsDy = n <= 6 ? [0] : n <= 16 ? [-0.5, 0.5] : [-0.7, 0.05, 0.75];
  const pos = [];
  for (let i = 0; i < n; i++) {
    const dy = rowsDy[i % rowsDy.length];
    const t = n === 1 ? 0.5 : i / (n - 1);
    const half = rx * Math.sqrt(1 - dy * dy) * (n <= 3 ? 0.55 : 0.95);
    pos.push({ x: cx - half + t * 2 * half, y: cy + dy * ry });
  }
  // Сначала рисуем дальние, потом ближние
  return pos.sort((a, b) => a.y - b.y || a.x - b.x);
}

export function buildCake(svg, count) {
  svg.replaceChildren();
  defs(svg);
  const n = Math.max(1, Math.min(30, Math.round(count) || 1));

  // Тень и тарелка
  el('ellipse', { cx: 180, cy: 312, rx: 150, ry: 18, fill: '#07051a', opacity: 0.55, filter: 'url(#soft)' }, svg);
  el('ellipse', { cx: 180, cy: 302, rx: 158, ry: 26, fill: 'url(#plate)' }, svg);
  el('ellipse', { cx: 180, cy: 298, rx: 146, ry: 20, fill: '#463D7A' }, svg);

  // Нижний ярус
  const bottom = tier(svg, {
    cx: 180, rx: 132, ry: 22, top: 214, bottom: 294,
    body: 'url(#tier-bottom)', frost: '#FFF3E3', frostLight: '#ffffff',
    drips: [[0.07, 12, 16], [0.2, 16, 30], [0.33, 11, 14], [0.46, 18, 36], [0.6, 12, 18], [0.73, 16, 28], [0.87, 12, 15]],
    seed: 7,
  });

  // Посыпка на нижнем ярусе
  const rand = seeded(42);
  const sprinkleColors = ['#FFC65C', '#FFF3E3', '#9FD8CB', '#C9A7FF'];
  for (let i = 0; i < 34; i++) {
    const x = bottom.x1 + 14 + rand() * (bottom.x2 - bottom.x1 - 28);
    const yMin = bottom.edge(x) + 26;
    const y = yMin + rand() * (294 - yMin);
    el('rect', {
      x: r1(x), y: r1(y), width: 7, height: 2.4, rx: 1.2,
      fill: sprinkleColors[i % sprinkleColors.length],
      transform: `rotate(${Math.round(rand() * 180)} ${r1(x + 3.5)} ${r1(y + 1.2)})`,
      opacity: 0.9,
    }, bottom.g);
  }

  // Верхний ярус
  tier(svg, {
    cx: 180, rx: 94, ry: 16, top: 142, bottom: 214,
    body: 'url(#tier-top)', frost: '#F58AAE', frostLight: '#FFC0D4',
    drips: [[0.1, 11, 18], [0.26, 14, 30], [0.42, 10, 14], [0.58, 15, 34], [0.75, 11, 20], [0.9, 10, 13]],
    seed: 3,
  });

  // Жемчужины по низу верхнего яруса
  for (let i = 0; i <= 16; i++) {
    const t = Math.PI - (i / 16) * Math.PI;
    const x = 180 + 92 * Math.cos(t);
    const y = 214 + 15 * Math.sin(t);
    el('circle', { cx: r1(x), cy: r1(y), r: 3.6, fill: '#FFF3E3' }, svg);
    el('circle', { cx: r1(x - 1), cy: r1(y - 1.2), r: 1.2, fill: '#fff', opacity: 0.9 }, svg);
  }

  // Свечи
  const h = n > 14 ? 34 : 42;
  const w = n > 20 ? 7.5 : 9;
  const positions = layoutCandles(n, { cx: 180, cy: 142, rx: 74, ry: 11 });
  const layer = el('g', { class: 'candles' }, svg);
  const candles = positions.map((p, idx) => {
    const g = el('g', { class: 'candle', transform: `translate(${r1(p.x)} ${r1(p.y)})`, 'data-i': idx }, layer);
    el('ellipse', { cx: 0, cy: 0.5, rx: w / 2 + 2, ry: 2.2, fill: '#7a2a4a', opacity: 0.35 }, g);
    el('rect', { x: -w / 2, y: -h, width: w, height: h, rx: 2, fill: 'url(#candle-stripes)' }, g);
    el('rect', { x: -w / 2, y: -h, width: w, height: h, rx: 2, fill: 'url(#candle-shade)' }, g);
    el('ellipse', { cx: 0, cy: -h, rx: w / 2, ry: 1.6, fill: '#FFF8EE' }, g);
    el('path', { class: 'wick', d: `M0 ${-h} q 1.4 -3 0 -6`, stroke: '#3B2A2A', 'stroke-width': 1.4, fill: 'none', 'stroke-linecap': 'round' }, g);

    const flameScale = n > 20 ? 0.7 : n > 12 ? 0.82 : 1;
    const flameWrap = el('g', { class: 'flame-wrap', transform: `translate(0 ${-h - 5}) scale(${flameScale})` }, g);
    el('circle', { class: 'halo', r: 20, cy: -8, fill: 'url(#halo)', opacity: 0.92 }, flameWrap);
    const flame = el('g', {
      class: 'flame',
      style: `--dur:${(0.9 + Math.random() * 0.8).toFixed(2)}s;--sway:${(2.4 + Math.random() * 2.2).toFixed(2)}s;--delay:-${(Math.random() * 2).toFixed(2)}s`,
    }, flameWrap);
    // .flame покачивается, .flame-core мерцает — разные элементы, чтобы transform не конфликтовал
    const core = el('g', { class: 'flame-core' }, flame);
    el('path', { d: 'M0 0 C 5.5 -3 6.5 -12 0 -24 C -6.5 -12 -5.5 -3 0 0 Z', fill: 'url(#flame-grad)' }, core);
    el('path', { d: 'M0 -1.5 C 2.4 -3 2.8 -7 0 -12 C -2.8 -7 -2.4 -3 0 -1.5 Z', fill: '#FFFDF4' }, core);

    const hit = el('rect', {
      class: 'candle-hit',
      x: -15, y: -h - 36, width: 30, height: h + 40, rx: 8,
      fill: 'transparent',
    }, g);
    return { g, hit, h, x: p.x, y: p.y, lit: true, index: idx };
  });

  function extinguish(c) {
    if (!c.lit) return false;
    c.lit = false;
    c.g.classList.add('out');
    c.hit.removeAttribute('tabindex');
    c.hit.setAttribute('aria-disabled', 'true');
    // Дымок
    const smoke = el('g', { class: 'smoke-wrap', transform: `translate(0 ${-c.h - 7})` }, c.g);
    [0, 1, 2].forEach((k) => {
      el('path', {
        class: 'smoke',
        d: k % 2
          ? 'M0 0 c 4 -6 -4 -12 0 -18 c 4 -6 -4 -12 0 -18'
          : 'M0 0 c -4 -6 4 -12 0 -18 c -4 -6 4 -12 0 -18',
        style: `animation-delay:${k * 0.18}s`,
      }, smoke);
    });
    setTimeout(() => smoke.remove(), 2800);
    return true;
  }

  return {
    candles,
    total: n,
    litCount: () => candles.filter((c) => c.lit).length,
    lit: () => candles.filter((c) => c.lit),
    extinguish,
  };
}
