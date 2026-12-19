// Перевод «настенного» времени в конкретной IANA-зоне в UTC-метку
// без сторонних библиотек: через Intl.DateTimeFormat.

function zoneOffsetMs(utcMs, timeZone) {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const p = {};
  for (const part of dtf.formatToParts(new Date(utcMs))) p[part.type] = part.value;
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/**
 * '2026-12-25T00:00:00' + 'Asia/Almaty' → миллисекунды UTC.
 * Если в строке уже есть смещение (Z или +05:00), зона игнорируется.
 */
export function zonedTimeToUtc(iso, timeZone) {
  if (/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(iso)) return Date.parse(iso);

  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) throw new Error(`Не удалось разобрать дату birthday: "${iso}"`);
  const [, y, mo, d, h = '0', mi = '0', s = '0'] = m;
  const wall = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);

  try {
    // Два прохода — корректно и рядом с переходом на летнее время
    let ts = wall - zoneOffsetMs(wall, timeZone);
    ts = wall - zoneOffsetMs(ts, timeZone);
    return ts;
  } catch (err) {
    console.warn(`Неизвестная зона "${timeZone}", считаю по времени браузера`, err);
    return new Date(+y, +mo - 1, +d, +h, +mi, +s).getTime();
  }
}

const pluralRules = new Intl.PluralRules('ru-RU');

/** plural(5, ['день', 'дня', 'дней']) → 'дней' */
export function plural(n, [one, few, many]) {
  const form = pluralRules.select(n);
  if (form === 'one') return one;
  if (form === 'few') return few;
  return many;
}

export const UNIT_WORDS = {
  days: ['день', 'дня', 'дней'],
  hours: ['час', 'часа', 'часов'],
  minutes: ['минута', 'минуты', 'минут'],
  seconds: ['секунда', 'секунды', 'секунд'],
};

const dateFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

/** '2024-01-20' → '20 января 2024 г.' без сдвига на часовой пояс */
export function formatDate(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return dateFmt.format(new Date(Date.UTC(y, m - 1, d || 1, 12))).replace(/\s?г\.$/, '');
}
