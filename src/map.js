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

export function createMemoryMap(screen, { memories, finale, here: hereCfg }) {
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
  let bounds = L.latLngBounds(latlngs);
  // «Мы здесь»: место праздника. Скрыто, пока не пройдены все воспоминания
  const here = hereCfg && Number.isFinite(hereCfg.lat) && Number.isFinite(hereCfg.lng) ? hereCfg : null;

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

  // index: -1 — вступление, 0..n-1 — воспоминания, затем «Мы здесь» (если задано) и финал
  let index = -1;
  const hereIndex = here ? items.length : -2;
  const last = items.length + (here ? 1 : 0);
  let hereMarker = null;
  let herePhotos = here && Array.isArray(here.photos) ? [...here.photos] : [];
  let uploadedLoaded = false;
  // Точка «Мы здесь» может открываться позже (here.opensAt): до этого — карточка с обратным отсчётом
  const opensAt = here?.opensAt ? Date.parse(here.opensAt) : NaN;
  const isLocked = () => Number.isFinite(opensAt) && Date.now() < opensAt;
  let lockTimer = 0;
  const api = here?.test ? '/api/photos?dry=1' : '/api/photos';
  let collapsed = false;
  let collapseY = 0;

  const photosOf = (m) => (Array.isArray(m.photos) && m.photos.length ? m.photos : m.photo ? [m.photo] : []);
  const currentPhotos = () => (index === hereIndex ? herePhotos : index >= 0 && index < items.length ? photosOf(items[index]) : []);

  /** Показать точку «Мы здесь» с продолжением пунктира */
  function revealHere() {
    if (!here || hereMarker) return;
    const at = L.latLng(here.lat, here.lng);
    L.polyline([latlngs[latlngs.length - 1], at], {
      color: '#FFC65C',
      weight: 2.5,
      opacity: 0.85,
      dashArray: '2 9',
      lineCap: 'round',
      className: 'memory-route memory-route-new',
      interactive: false,
    }).addTo(map);
    hereMarker = L.marker(at, {
      icon: L.divIcon({
        className: 'heart-icon heart-icon-here',
        html: `<span class="heart-marker"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART}"/></svg><b>★</b></span>`,
        iconSize: [44, 44],
        iconAnchor: [22, 40],
      }),
      keyboard: true,
      title: here.title,
      alt: here.title,
      riseOnHover: true,
    }).addTo(map);
    hereMarker.on('click', () => go(hereIndex));
    bounds = L.latLngBounds([...latlngs, at]);
  }

  async function loadUploaded() {
    try {
      const res = await fetch(api, { cache: 'no-store' });
      if (!res.ok) return;
      const { photos = [] } = await res.json();
      const own = Array.isArray(here.photos) ? here.photos : [];
      herePhotos = [...photos.map((p) => p.url), ...own];
      uploadedLoaded = true;
      if (index === hereIndex) renderHereGallery();
    } catch {
      /* без сети просто покажем то, что есть */
    }
  }

  function renderHereGallery() {
    const slot = body.querySelector('.here-gallery');
    if (!slot) return;
    slot.innerHTML = herePhotos.length
      ? galleryHtml({ photos: herePhotos })
      : `<p class="here-empty">${uploadedLoaded ? 'Пока здесь пусто — самое время это исправить.' : 'Загружаю фото…'}</p>`;
    bindGallery();
  }

  function bindGallery() {
    body.querySelectorAll('[data-photo]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const title = index === hereIndex ? here.title : items[index].title;
        openLightbox(currentPhotos(), Number(btn.dataset.photo), title);
      }),
    );
  }

  /** Уменьшаем фото прямо в телефоне: быстрее загрузка, меньше трафика */
  function shrink(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const max = 1600;
        const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.naturalWidth * k);
        canvas.height = Math.round(img.naturalHeight * k);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        canvas.toBlob((b) => resolve(b || file), 'image/jpeg', 0.85);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(file); // не смогли открыть (например, HEIC вне Safari) — отправим как есть
      };
      img.src = url;
    });
  }

  async function uploadFiles(files) {
    const status = body.querySelector('.here-status');
    const label = body.querySelector('.here-upload');
    const say = (t, kind = '') => {
      if (!status) return;
      status.hidden = false;
      status.textContent = t;
      status.dataset.kind = kind;
      status.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    label?.classList.add('is-busy');
    let done = 0;
    try {
      for (const file of files) {
        say(files.length > 1 ? `Загружаю ${done + 1} из ${files.length}…` : 'Загружаю…');
        const blob = await shrink(file);
        const res = await fetch(api, {
          method: 'POST',
          headers: { 'content-type': blob.type || file.type || 'image/jpeg' },
          body: blob,
        });
        if (!res.ok) {
          const { error } = await res.json().catch(() => ({}));
          throw new Error(error || 'Не получилось загрузить');
        }
        const { url } = await res.json();
        herePhotos = [url, ...herePhotos];
        done += 1;
        if (index === hereIndex) renderHereGallery();
      }
      say(done > 1 ? `Готово! ${done} фото сохранены на карте` : 'Готово! Фото сохранено на карте', 'ok');
    } catch (err) {
      say(`${err.message}. Попробуй ещё раз.`, 'error');
    } finally {
      label?.classList.remove('is-busy');
    }
  }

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
          `<button class="gallery-item" type="button" role="listitem" data-photo="${i}" aria-label="Открыть фото ${i + 1} из ${photos.length}"><img src="${esc(src)}" alt="" decoding="async" /></button>`,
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
    } else if (index === hereIndex && isLocked()) {
      title = 'Последняя точка';
      html = `
        <p class="sheet-text">Откроется в ${new Date(opensAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Almaty' })}. Потерпи немного)</p>
        <p class="here-lock" aria-live="off"></p>`;
    } else if (index === hereIndex) {
      title = here.title;
      html = `
        ${here.test ? '<p class="here-test">Тестовый режим: фото сохранятся отдельно и на настоящем сайте не появятся</p>' : ''}
        ${here.text ? `<p class="sheet-text">${esc(here.text)}</p>` : ''}
        <div class="here-gallery"></div>
        <p class="here-status" role="status" aria-live="polite" hidden></p>
        <label class="btn btn-primary here-upload">
          <input type="file" accept="image/*" multiple hidden />
          <span>Добавить фото</span>
        </label>`;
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
    bindGallery();
    clearInterval(lockTimer);
    if (index === hereIndex && isLocked()) {
      const el = body.querySelector('.here-lock');
      const tick = () => {
        const left = Math.max(0, Math.ceil((opensAt - Date.now()) / 1000));
        const h = Math.floor(left / 3600);
        const mm = String(Math.floor((left % 3600) / 60)).padStart(2, '0');
        const ss = String(left % 60).padStart(2, '0');
        el.textContent = h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
        if (!isLocked()) {
          clearInterval(lockTimer);
          go(hereIndex);
        }
      };
      tick();
      lockTimer = setInterval(tick, 1000);
    } else if (index === hereIndex) {
      renderHereGallery();
      loadUploaded();
      const input = body.querySelector('.here-upload input');
      input.addEventListener('change', () => {
        const files = [...input.files];
        input.value = '';
        if (files.length) uploadFiles(files);
      });
    }

    count.textContent =
      index === hereIndex ? (isLocked() ? 'Скоро' : 'Сейчас') : index >= 0 && index < items.length ? `${index + 1} из ${items.length}` : '';
    prevBtn.disabled = index === -1;
    nextBtn.disabled = index === last;

    markers.forEach((mk, i) => mk.getElement()?.classList.toggle('is-active', i === index));
    hereMarker?.getElement()?.classList.toggle('is-active', index === hereIndex);
    sheet.dataset.kind = index === -1 ? 'intro' : index === last ? 'finale' : index === hereIndex ? 'here' : 'memory';
  }

  function go(i) {
    index = Math.max(-1, Math.min(last, i));
    if (here && index >= hereIndex && !isLocked()) revealHere();
    render();
    setCollapsed(false);
    // Высота карточки меняется вместе с содержимым — летим после перерисовки
    requestAnimationFrame(() => {
      if (index >= 0 && index < items.length) flyToPoint(latlngs[index], 14);
      else if (index === hereIndex && !isLocked()) flyToPoint(L.latLng(here.lat, here.lng), 15);
      else if (index === hereIndex) flyToPoint(latlngs[latlngs.length - 1], 13);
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
