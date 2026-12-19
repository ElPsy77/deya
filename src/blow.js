// Детектор дуновения в микрофон на Web Audio API.
//
// Как это работает:
//  1. Первые CALIBRATION_MS слушаем комнату и запоминаем уровень фона.
//  2. Дальше на каждом кадре считаем:
//     - RMS-громкость сигнала;
//     - энергию в низких частотах (≈80–500 Гц): дуновение даёт широкий шум
//       с сильным упором в низы, на микрофоне это почти «ветер».
//  3. Дуновение засчитывается, только если обе величины держатся выше порога
//     не меньше HOLD_MS подряд, поэтому одиночный хлопок свечи не гасит.

const CALIBRATION_MS = 1500;
const HOLD_MS = 180; // сколько держать порог до первого срабатывания
const REPEAT_MS = 220; // как часто гасить следующие свечи, если дуть дальше
const GAP_MS = 140; // короткие провалы внутри одного дуновения не сбрасывают счёт
const LOW_HZ = [80, 500];

/**
 * Создать AudioContext нужно синхронно внутри обработчика клика:
 * иначе iOS Safari оставит его в состоянии suspended.
 */
export function createAudioContextFromGesture() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  const ctx = new AC();
  ctx.resume?.();
  return ctx;
}

export function micSupported() {
  return Boolean(window.isSecureContext && navigator.mediaDevices?.getUserMedia);
}

export class BlowDetector {
  /**
   * @param {object} handlers
   * @param {(level:number, over:boolean) => void} handlers.onLevel — 0..1, порог на 0.5
   * @param {(strength:number) => void} handlers.onBlow — сила 0..1
   * @param {(state:'calibrating'|'listening'|'blowing') => void} handlers.onState
   */
  constructor({ onLevel, onBlow, onState }) {
    this.onLevel = onLevel;
    this.onBlow = onBlow;
    this.onState = onState;
    this.raf = 0;
    this.stream = null;
    this.ctx = null;
    this.running = false;
  }

  async start(ctx) {
    this.ctx = ctx;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        // Шумоподавление и автоусиление «съедают» дуновение — выключаем
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });

    // На iOS контекст может снова уснуть, пока показывался запрос доступа
    if (ctx.state !== 'running') await ctx.resume().catch(() => {});

    const source = ctx.createMediaStreamSource(this.stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.25;
    source.connect(analyser);
    // Старым Safari нужен путь до destination, иначе граф не обрабатывается.
    // Нулевой gain — чтобы не было эха в динамиках.
    const mute = ctx.createGain();
    mute.gain.value = 0;
    analyser.connect(mute).connect(ctx.destination);

    this.analyser = analyser;
    this.timeData = new Float32Array(analyser.fftSize);
    this.byteData = new Uint8Array(analyser.fftSize);
    this.freqData = new Float32Array(analyser.frequencyBinCount);
    const binHz = ctx.sampleRate / analyser.fftSize;
    this.lowBins = [Math.max(1, Math.floor(LOW_HZ[0] / binHz)), Math.ceil(LOW_HZ[1] / binHz)];

    this.startedAt = performance.now();
    this.calib = { rms: [], low: [] };
    this.rmsTh = Infinity;
    this.lowTh = Infinity;
    this.holdStart = 0;
    this.lastAbove = 0;
    this.lastFire = 0;
    this.state = null;
    this.running = true;
    this.setState('calibrating');
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  setState(s) {
    if (this.state === s) return;
    this.state = s;
    this.onState?.(s);
  }

  measure() {
    const a = this.analyser;
    let sum = 0;
    if (a.getFloatTimeDomainData) {
      a.getFloatTimeDomainData(this.timeData);
      for (let i = 0; i < this.timeData.length; i++) sum += this.timeData[i] ** 2;
    } else {
      a.getByteTimeDomainData(this.byteData);
      for (let i = 0; i < this.byteData.length; i++) sum += ((this.byteData[i] - 128) / 128) ** 2;
    }
    const rms = Math.sqrt(sum / a.fftSize);

    a.getFloatFrequencyData(this.freqData);
    let low = 0;
    const [from, to] = this.lowBins;
    for (let i = from; i <= to; i++) low += 10 ** (this.freqData[i] / 20); // дБ → линейная амплитуда
    low /= to - from + 1;
    return { rms, low: Number.isFinite(low) ? low : 0 };
  }

  loop(now) {
    if (!this.running) return;
    const { rms, low } = this.measure();

    if (now - this.startedAt < CALIBRATION_MS) {
      this.calib.rms.push(rms);
      this.calib.low.push(low);
      this.onLevel?.(0, false);
      this.raf = requestAnimationFrame(this.loop);
      return;
    }

    if (this.rmsTh === Infinity) {
      // Адаптивный порог: 90-й перцентиль фона × запас, но не ниже разумного минимума
      const p90 = (arr) => {
        const s = [...arr].sort((x, y) => x - y);
        return s[Math.floor(s.length * 0.9)] || 0;
      };
      // Порог мягкий: дуть должно быть легко даже с расстояния вытянутой руки
      this.rmsTh = Math.min(0.12, Math.max(0.02, p90(this.calib.rms) * 2.5));
      this.lowTh = Math.max(0.001, p90(this.calib.low) * 2.5);
      this.setState('listening');
    }

    const over = rms > this.rmsTh && low > this.lowTh;
    const level = Math.min(1, rms / (this.rmsTh * 2));
    this.onLevel?.(level, over);

    if (over) {
      if (!this.holdStart || now - this.lastAbove > GAP_MS) this.holdStart = now;
      this.lastAbove = now;
      this.setState('blowing');
      const held = now - this.holdStart;
      if (held >= HOLD_MS && now - this.lastFire >= REPEAT_MS) {
        this.lastFire = now;
        const strength = Math.min(1, (rms - this.rmsTh) / (this.rmsTh * 3));
        this.onBlow?.(strength);
      }
    } else if (now - this.lastAbove > GAP_MS) {
      this.holdStart = 0;
      this.setState('listening');
    }

    this.raf = requestAnimationFrame(this.loop);
  }

  /** Останавливает анализ и выключает микрофон (гаснет индикатор записи) */
  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.ctx && this.ctx.state !== 'closed') this.ctx.close().catch(() => {});
    this.ctx = null;
  }
}
