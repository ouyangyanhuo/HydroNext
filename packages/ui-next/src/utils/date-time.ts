const dayInMs = 86_400_000;
const minuteInMs = 60_000;

export const pad2 = (value: number) => String(value).padStart(2, '0');

function daysInMonth(year: number, month: number) {
  const end = new Date(0);
  end.setUTCFullYear(year, month, 0);
  return end.getUTCDate();
}

export function clampCalendarDate(year: number, month: number, day: number) {
  const y = Math.min(9999, Math.max(1, year));
  const m = Math.min(12, Math.max(1, month));
  const d = Math.min(daysInMonth(y, m), Math.max(1, day));
  return `${String(y).padStart(4, '0')}-${pad2(m)}-${pad2(d)}`;
}

export function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().startsWith(value);
}

export function isClockTime(value: string) {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function shiftCalendarDate(value: string, days: number, months = 0) {
  const date = new Date(`${value}T00:00:00Z`);
  if (months) {
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + months + 1, 0);
    date.setUTCDate(Math.min(day, date.getUTCDate()));
  }
  date.setUTCDate(date.getUTCDate() + days);
  const next = date.toISOString().slice(0, 10);
  return isCalendarDate(next) ? next : value;
}

export function getZonedDateTimeFormatter(timeZone: string) {
  return new Intl.DateTimeFormat('en-CA-u-ca-gregory-nu-latn', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
}

export function getZonedDateTime(timestamp: number, formatter: Intl.DateTimeFormat) {
  const parts = Object.fromEntries(formatter.formatToParts(timestamp).map(({ type, value }) => [type, value]));
  return { date: `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

function wallClockTimestamp(date: string, time: string) {
  return Date.parse(`${date}T${time}:00Z`);
}

export function resolveZonedDateTime(date: string, time: string, formatter: Intl.DateTimeFormat, original?: number) {
  if (!isCalendarDate(date) || !isClockTime(time)) return null;
  const wallClock = wallClockTimestamp(date, time);
  const getWallClock = (instant: number) => {
    const parts = getZonedDateTime(instant, formatter);
    return wallClockTimestamp(parts.date, parts.time);
  };
  // Round trips must match the selected wall time. An overlap has two valid
  // instants (prefer the existing one, otherwise the earlier); a gap has none.
  if (original !== undefined && Number.isFinite(original) && getWallClock(original) === wallClock) {
    const timestamp = Math.floor(original / minuteInMs) * minuteInMs;
    return { timestamp, offset: (wallClock - timestamp) / minuteInMs };
  }
  const candidates = [wallClock - dayInMs, wallClock, wallClock + dayInMs]
    .map((sample) => wallClock - (getWallClock(sample) - sample))
    .filter((instant) => getWallClock(instant) === wallClock);
  if (!candidates.length) return null;
  const timestamp = Math.min(...candidates);
  return { timestamp, offset: (wallClock - timestamp) / minuteInMs };
}
