// Карта воспоминаний на Leaflet.
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { formatDate, plural } from './time.js';
import { motion } from './motion.js';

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

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

export function createMemoryMap(screen, { memories, finale }) {
  const mapEl = screen.querySelector('#map');
  const sheet = screen.querySelector('.sheet');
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
  L.control.attribution({ position: 'topright', prefix: false }).addTo(map);
  map.fitBounds(bounds, { padding: [40, 40] });

  let tileLayer = L.tileLayer(TILES.watercolor.url, TILES.watercolor.options).addTo(map);
  mapEl.dataset.tiles = 'watercolor';
  let loaded = 0;
  let failed = 0;
  tileLayer.on('tileload', () => (loaded += 1));
  tileLayer.on('tileerror', () => {
    failed += 1;
    // Ни одна плитка не загрузилась — домен не подключён в Stadia или сервис недоступен
    if (failed >= 3 && loaded === 0 && mapEl.dataset.tiles === 'watercolor') {
      map.removeLayer(tileLayer);
      tileLayer = L.tileLayer(TILES.osm.url, TILES.osm.options).addTo(map);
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

  function isWide() {
    return window.matchMedia('(min-width: 760px)').matches;
  }

  /** Отступы, чтобы точка не пряталась под карточкой */
  function overlayOffset() {
    if (isWide()) return L.point(-(sheet.offsetWidth + 32) / 2, 0);
    return L.point(0, sheet.offsetHeight / 2);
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
      : { paddingTopLeft: [pad, pad + 20], paddingBottomRight: [pad, sheet.offsetHeight + pad] };
    if (motion.reduced) map.fitBounds(bounds, { ...opts, animate: false });
    else map.flyToBounds(bounds, { ...opts, duration: 1.4 });
  }

  function render() {
    let html;
    if (index === -1) {
      html = `
        <h2 class="sheet-title">Наши места</h2>
        <p class="sheet-text">${items.length} ${plural(items.length, ['точка', 'точки', 'точек'])} на карте, где нам было особенно хорошо. Листай по порядку или нажимай на сердечки.</p>
        <button class="btn btn-primary sheet-start" type="button">Начать с первого</button>`;
    } else if (index === last) {
      html = `
        <h2 class="sheet-title">${esc(finale.title)}</h2>
        <p class="sheet-text">${esc(finale.text)}</p>
        <p class="sheet-signature">${esc(finale.signature)}</p>
        <button class="btn btn-ghost sheet-restart" type="button">Посмотреть сначала</button>`;
    } else {
      const m = items[index];
      html = [
        m.photo &&
          `<figure class="sheet-photo"><img src="${esc(m.photo)}" alt="${esc(m.title)}" loading="lazy" decoding="async" /></figure>`,
        m.date && `<p class="sheet-date"><time datetime="${esc(m.date)}">${formatDate(m.date)}</time></p>`,
        `<h2 class="sheet-title">${esc(m.title)}</h2>`,
        m.text && `<p class="sheet-text">${esc(m.text)}</p>`,
      ]
        .filter(Boolean)
        .join('');
    }
    body.innerHTML = html;
    body.scrollTop = 0;
    body.querySelector('.sheet-start')?.addEventListener('click', () => go(0));
    body.querySelector('.sheet-restart')?.addEventListener('click', () => go(-1));

    count.textContent = index >= 0 && index < last ? `${index + 1} из ${items.length}` : '';
    prevBtn.disabled = index === -1;
    nextBtn.disabled = index === last;

    markers.forEach((mk, i) => mk.getElement()?.classList.toggle('is-active', i === index));
    sheet.dataset.kind = index === -1 ? 'intro' : index === last ? 'finale' : 'memory';
  }

  function go(i) {
    index = Math.max(-1, Math.min(last, i));
    setCollapsed(false);
    render();
    // Высота карточки меняется вместе с содержимым — летим после перерисовки
    requestAnimationFrame(() => {
      if (index >= 0 && index < last) flyToPoint(latlngs[index], 15);
      else flyToAll();
    });
  }

  function setCollapsed(v) {
    sheet.classList.toggle('is-collapsed', v);
    handle.setAttribute('aria-expanded', String(!v));
    handle.setAttribute('aria-label', v ? 'Развернуть карточку' : 'Свернуть карточку');
  }

  prevBtn.addEventListener('click', () => go(index - 1));
  nextBtn.addEventListener('click', () => go(index + 1));
  handle.addEventListener('click', () => setCollapsed(!sheet.classList.contains('is-collapsed')));

  // Свайп по карточке влево/вправо на телефоне
  let sx = 0;
  let sy = 0;
  sheet.addEventListener('touchstart', (e) => {
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
  }, { passive: true });
  sheet.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(index + (dx < 0 ? 1 : -1));
  }, { passive: true });

  document.addEventListener('keydown', (e) => {
    if (document.body.dataset.screen !== 'map') return;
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
        flyToAll();
      });
    },
  };
}
