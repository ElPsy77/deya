// Карта воспоминаний на Leaflet.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { formatDate, plural } from './time.js';
import { motion } from './motion.js';
import { openLightbox, isLightboxOpen } from './lightbox.js';

const HEART = 'M12 21.2 3.9 13.3a5.2 5.2 0 0 1 0-7.4 5.3 5.3 0 0 1 7.5 0l.6.6.6-.6a5.3 5.3 0 0 1 7.5 0 5.2 5.2 0 0 1 0 7.4Z';

// Основная подложка — акварель Stamen Watercolor от Stadia Maps.
// Ключ в коде не нужен: Stadia пускает запросы с доменов, добавленных в их кабинете.
// Если домен не добавлен (или Stadia недоступна), сайт сам переключится
// на OpenStreetMap: ключ не нужен, тёмный вид задаётся CSS-фильтром.
const TILES = {
  watercolor: {
    url: 'https://tiles.stadiamaps.com/tiles/stamen_watercolor/{z}/{x}/{y}.jpg',
    options: {
      maxNativeZoom: 16,
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://stadiamaps.com/">Stadia Maps</a> ' +
        '&copy; <a href="https://stamen.com/">Stamen Design</a> ' +
        '&copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> ' +
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    },
  },
  osm: {
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    options: {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    },
  },
};

// Меньше плиток в памяти: iPhone при нехватке видеопамяти перестаёт рисовать слой карты целиком
const TILE_DEFAULTS = { keepBuffer: 1, updateWhenZooming: false, updateWhenIdle: true };

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

export function createMemoryMap(screen, { memories, finale }) {
  const mapEl = screen.querySelector('#map');
  const sheet = screen.querySelector('.sheet');
  const head = sheet.querySelector('.sheet-head');
  const body = sheet.querySelector('.sheet-body');
  const count = sheet.querySelector('.nav-count');
  const prevBtn = sheet.querySelector('[data-nav="prev"]');
  const nextBtn = sheet.querySelector('[data-nav="next"]');
  const handle = sheet.querySelector('.sheet-handle');

  // По дате — только если даты есть у всех мест; иначе порядок как в конфиге
  const items = memories.every((m) => m.date)
    ? [...memories].sort((a, b) => a.date.localeCompare(b.date))
    : [...memories];
  const latlngs = items.map((m) => L.latLng(m.lat, m.lng));
  const bounds = L.latLngBounds(latlngs);

  const map = L.map(mapEl, {
    zoomControl: false,
    attributionControl: false,
    zoomSnap: 1, // только целые масштабы: на дробных между плитками акварели видны швы
  });
  // Снизу карточка, поэтому управление и копирайты — справа сверху
  L.control.zoom({ position: 'topright' }).addTo(map);
  const attribution = L.control.attribution({ position: 'topright', prefix: false }).addTo(map);
  // На телефоне копирайты свёрнуты в значок «©», по нажатию раскрываются
  const attrEl = attribution.getContainer();
  attrEl.setAttribute('role', 'button');
  attrEl.setAttribute('tabindex', '0');
  attrEl.setAttribute('aria-label', 'Источники карты');
  attrEl.setAttribute('aria-expanded', 'false');
  const toggleAttr = (open) => {
    const v = open ?? !attrEl.classList.contains('is-open');
    attrEl.classList.toggle('is-open', v);
    attrEl.setAttribute('aria-expanded', String(v));
  };
  attrEl.addEventListener('click', (e) => {
    if (e.target.closest('a') && attrEl.classList.contains('is-open')) return;
    toggleAttr();
  });
  attrEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggleAttr();
    }
  });
  map.on('click movestart', () => toggleAttr(false));
  map.fitBounds(bounds, { padding: [40, 40] });

  let tileLayer = L.tileLayer(TILES.watercolor.url, { ...TILE_DEFAULTS, ...TILES.watercolor.options }).addTo(map);
  mapEl.dataset.tiles = 'watercolor';
  let loaded = 0;
  let failed = 0;
  tileLayer.on('tileload', () => (loaded += 1));
  tileLayer.on('tileerror', () => {
    failed += 1;
    // Ни одна плитка не загрузилась — домен не подключён в Stadia или сервис недоступен
    if (failed >= 3 && loaded === 0 && mapEl.dataset.tiles === 'watercolor') {
      map.removeLayer(tileLayer);
      tileLayer = L.tileLayer(TILES.osm.url, { ...TILE_DEFAULTS, ...TILES.osm.options }).addTo(map);
      mapEl.dataset.tiles = 'osm';
    }
  });

  // Пунктир по хронологии
  L.polyline(latlngs, {
    color: '#FFC65C',
    weight: 2.5,
    opacity: 0.85,
    dashArray: '2 9',
    lineCap: 'round',
    className: 'memory-route',
    interactive: false,
  }).addTo(map);

  const markers = items.map((m, i) => {
    const icon = L.divIcon({
      className: 'heart-icon',
      html: `<span class="heart-marker"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART}"/></svg><b>${i + 1}</b></span>`,
      iconSize: [44, 44],
      iconAnchor: [22, 40],
    });
    const marker = L.marker([m.lat, m.lng], {
      icon,
      keyboard: true,
      title: m.title,
      alt: m.title,
      riseOnHover: true,
    }).addTo(map);
    marker.on('click', () => go(i));
    return marker;
  });

  // index: -1 — вступление, 0..n-1 — воспоминания, n — финал
  let index = -1;
  const last = items.length;
  let collapsed = false;
  let collapseY = 0;

  const photosOf = (m) => (Array.isArray(m.photos) && m.photos.length ? m.photos : m.photo ? [m.photo] : []);

  function isWide() {
    return window.matchMedia('(min-width: 760px)').matches;
  }

  /** Сколько карточки видно над картой */
  function visibleSheetHeight() {
    return collapsed ? sheet.offsetHeight - collapseY : sheet.offsetHeight;
  }

  /** Отступы, чтобы точка не пряталась под карточкой */
  function overlayOffset() {
    if (isWide()) return L.point(-(sheet.offsetWidth + 32) / 2, 0);
    return L.point(0, visibleSheetHeight() / 2);
  }

  function flyToPoint(latlng, zoom) {
    const target = map.unproject(map.project(latlng, zoom).add(overlayOffset()), zoom);
    if (motion.reduced) map.setView(target, zoom, { animate: false });
    else map.flyTo(target, zoom, { duration: 1.6, easeLinearity: 0.2 });
  }

  function flyToAll() {
    const pad = 36;
    const opts = isWide()
      ? { paddingTopLeft: [sheet.offsetWidth + 32 + pad, pad], paddingBottomRight: [pad, pad] }
      : { paddingTopLeft: [pad, pad + 20], paddingBottomRight: [pad, visibleSheetHeight() + pad] };
    if (motion.reduced) map.fitBounds(bounds, { ...opts, animate: false });
    else map.flyToBounds(bounds, { ...opts, duration: 1.4 });
  }

  function galleryHtml(m) {
    const photos = photosOf(m);
    if (!photos.length) return '';
    return `<div class="gallery${photos.length === 1 ? ' is-single' : ''}" role="list" aria-label="Фото">${photos
      .map(
        (src, i) =>
          `<button class="gallery-item" type="button" role="listitem" data-photo="${i}" aria-label="Открыть фото ${i + 1} из ${photos.length}"><img src="${esc(src)}" alt="" loading="lazy" decoding="async" /></button>`,
      )
      .join('')}</div>`;
  }

  function render() {
    let title;
    let html;
    if (index === -1) {
      title = 'Наши места';
      html = `
        <p class="sheet-text">${items.length} ${plural(items.length, ['место', 'места', 'мест'])} на карте, где нам, твоим близким, было особенно хорошо. Листай по порядку или нажимай на сердечко.</p>
        <button class="btn btn-primary sheet-start" type="button">Начать с первого</button>`;
    } else if (index === last) {
      title = finale.title;
      html = `
        <p class="sheet-text">${esc(finale.text)}</p>
        <p class="sheet-signature">${esc(finale.signature)}</p>
        <button class="btn btn-ghost sheet-restart" type="button">Посмотреть сначала</button>`;
    } else {
      const m = items[index];
      title = m.title;
      html = [
        m.date && `<p class="sheet-date"><time datetime="${esc(m.date)}">${formatDate(m.date)}</time></p>`,
        galleryHtml(m),
        m.text && `<p class="sheet-text">${esc(m.text)}</p>`,
      ]
        .filter(Boolean)
        .join('');
    }
    head.innerHTML = `<h2 class="sheet-title">${esc(title)}</h2>`;
    body.innerHTML = html;
    body.hidden = !html.trim();
    body.scrollTop = 0;
    body.querySelector('.sheet-start')?.addEventListener('click', () => go(0));
    body.querySelector('.sheet-restart')?.addEventListener('click', () => go(-1));
    body.querySelectorAll('[data-photo]').forEach((btn) =>
      btn.addEventListener('click', () => openLightbox(photosOf(items[index]), Number(btn.dataset.photo), items[index].title)),
    );

    count.textContent = index >= 0 && index < last ? `${index + 1} из ${items.length}` : '';
    prevBtn.disabled = index === -1;
    nextBtn.disabled = index === last;

    markers.forEach((mk, i) => mk.getElement()?.classList.toggle('is-active', i === index));
    sheet.dataset.kind = index === -1 ? 'intro' : index === last ? 'finale' : 'memory';
  }

  function go(i) {
    index = Math.max(-1, Math.min(last, i));
    render();
    setCollapsed(false);
    // Высота карточки меняется вместе с содержимым — летим после перерисовки
    requestAnimationFrame(() => {
      if (index >= 0 && index < last) flyToPoint(latlngs[index], 14);
      else flyToAll();
    });
  }

  // ── Свёрнутая карточка: видна только шапка с названием ──────────
  function measureCollapse() {
    // Оставляем видимыми «ручку» и шапку с названием (+ отступ под полоску «домой» на iPhone)
    const safe = parseFloat(getComputedStyle(sheet).paddingBottom) || 14;
    const peek = head.offsetTop + head.offsetHeight + Math.max(10, safe);
    collapseY = Math.max(0, sheet.offsetHeight - peek);
    sheet.style.setProperty('--collapse-y', `${collapseY}px`);
  }

  function setCollapsed(v) {
    collapsed = Boolean(v) && !isWide();
    measureCollapse();
    sheet.classList.toggle('is-collapsed', collapsed);
    handle.setAttribute('aria-expanded', String(!collapsed));
    handle.setAttribute('aria-label', collapsed ? 'Развернуть карточку' : 'Свернуть карточку');
    // Спрятанная часть не должна ловить фокус
    body.toggleAttribute('inert', collapsed);
    sheet.querySelector('.sheet-nav').toggleAttribute('inert', collapsed);
  }

  prevBtn.addEventListener('click', () => go(index - 1));
  nextBtn.addEventListener('click', () => go(index + 1));
  handle.addEventListener('click', () => setCollapsed(!collapsed));
  head.addEventListener('click', () => collapsed && setCollapsed(false));
  window.addEventListener('resize', () => setCollapsed(collapsed));

  // Жесты на карточке: вниз/вверх — свернуть/развернуть (карточка едет за пальцем),
  // влево/вправо — соседнее место (кроме галереи: там листаются фото)
  let drag = null;
  sheet.addEventListener('touchstart', (e) => {
    if (isWide() || isLightboxOpen() || e.touches.length > 1) return;
    const t = e.touches[0];
    measureCollapse();
    drag = {
      x0: t.clientX,
      y0: t.clientY,
      t0: performance.now(),
      dir: null,
      base: collapsed ? collapseY : 0,
      inGallery: Boolean(e.target.closest('.gallery')),
      inBody: body.contains(e.target),
    };
  }, { passive: true });

  sheet.addEventListener('touchmove', (e) => {
    if (!drag) return;
    const t = e.touches[0];
    const dx = t.clientX - drag.x0;
    const dy = t.clientY - drag.y0;
    if (!drag.dir) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      drag.dir = Math.abs(dy) > Math.abs(dx) ? 'v' : 'h';
      // Длинный текст сначала прокручивается, и только от самого верха карточка тянется вниз
      const scrollable = body.scrollHeight > body.clientHeight + 1;
      if (drag.dir === 'v' && drag.inBody && !collapsed && scrollable && (dy < 0 || body.scrollTop > 0)) {
        drag.dir = 'scroll';
      }
      if (drag.dir === 'v') sheet.classList.add('is-dragging');
    }
    if (drag.dir !== 'v') return;
    e.preventDefault();
    let y = drag.base + dy;
    // Лёгкое сопротивление за пределами крайних положений
    if (y < 0) y = y / 4;
    if (y > collapseY) y = collapseY + (y - collapseY) / 4;
    sheet.style.transform = `translateY(${y}px)`;
  }, { passive: false });

  sheet.addEventListener('touchend', (e) => {
    if (!drag) return;
    const d = drag;
    drag = null;
    const t = e.changedTouches[0];
    const dx = t.clientX - d.x0;
    const dy = t.clientY - d.y0;
    if (d.dir === 'h') {
      if (!d.inGallery && Math.abs(dx) > 60) go(index + (dx < 0 ? 1 : -1));
      return;
    }
    if (d.dir !== 'v') return;
    sheet.classList.remove('is-dragging');
    sheet.style.transform = '';
    const v = dy / Math.max(1, performance.now() - d.t0); // px/мс
    if (d.base === 0) setCollapsed(dy > 70 || v > 0.45);
    else setCollapsed(!(dy < -40 || v < -0.45));
  });

  sheet.addEventListener('touchcancel', () => {
    drag = null;
    sheet.classList.remove('is-dragging');
    sheet.style.transform = '';
  });

  document.addEventListener('keydown', (e) => {
    if (document.body.dataset.screen !== 'map' || isLightboxOpen()) return;
    // Внутри самой карты стрелки двигают карту — не мешаем Leaflet
    if (mapEl.contains(e.target) || e.target.closest?.('input, textarea')) return;
    if (e.key === 'ArrowRight') go(index + 1);
    if (e.key === 'ArrowLeft') go(index - 1);
  });

  render();

  return {
    activate() {
      map.invalidateSize();
      requestAnimationFrame(() => {
        map.invalidateSize();
        setCollapsed(false);
        flyToAll();
      });
    },
  };
}
