/**
 * Pure business-calendar arithmetic. Time-zone math uses Intl.DateTimeFormat only
 * (no external library): wall-clock times in `cal.tz` are converted to UTC instants.
 */
import type { BusinessCalendar } from '#config/business-hours.js';

export type { BusinessCalendar };

const MINUTE = 60_000;
/** Safety bound for calendar walks (a full year of non-business days). */
const MAX_DAY_SCAN = 400;

interface LocalDate {
  y: number;
  m: number; // 1–12
  d: number;
}
interface LocalParts extends LocalDate {
  hh: number;
  mm: number;
  ss: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(tz, f);
  }
  return f;
}

/** Wall-clock parts of an instant in `tz`. */
export function localParts(t: Date, tz: string): LocalParts {
  const parts = Object.fromEntries(formatter(tz).formatToParts(t).map((p) => [p.type, p.value]));
  return {
    y: Number(parts['year']),
    m: Number(parts['month']),
    d: Number(parts['day']),
    hh: Number(parts['hour']) % 24,
    mm: Number(parts['minute']),
    ss: Number(parts['second']),
  };
}

/** Offset (ms) of `tz` from UTC at instant `t`. */
function tzOffset(t: number, tz: string): number {
  const p = localParts(new Date(t), tz);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss);
  return asUtc - Math.floor(t / 1000) * 1000;
}

/** UTC instant of a wall-clock time in `tz` (two passes handle DST edges). */
export function zonedToUtc(date: LocalDate, hh: number, mm: number, tz: string): Date {
  const guess = Date.UTC(date.y, date.m - 1, date.d, hh, mm);
  let t = guess - tzOffset(guess, tz);
  t = guess - tzOffset(t, tz);
  return new Date(t);
}

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: LocalDate) => `${d.y}-${pad(d.m)}-${pad(d.d)}`;
const hm = (s: string): [number, number] => {
  const [h, m] = s.split(':').map(Number);
  return [h ?? 0, m ?? 0];
};

function addDays(d: LocalDate, n: number): LocalDate {
  const t = new Date(Date.UTC(d.y, d.m - 1, d.d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

export function isBusinessDay(d: LocalDate, cal: BusinessCalendar): boolean {
  const dow = new Date(Date.UTC(d.y, d.m - 1, d.d)).getUTCDay();
  return cal.days.includes(dow) && !cal.holidays.has(ymd(d));
}

const dayStart = (d: LocalDate, cal: BusinessCalendar) => zonedToUtc(d, ...hm(cal.start), cal.tz);
const dayEnd = (d: LocalDate, cal: BusinessCalendar) => zonedToUtc(d, ...hm(cal.end), cal.tz);

/** Opening time of the first business day on or after `d`. */
function firstOpeningOnOrAfter(d: LocalDate, cal: BusinessCalendar): Date {
  let cur = d;
  for (let i = 0; i < MAX_DAY_SCAN; i++) {
    if (isBusinessDay(cur, cal)) return dayStart(cur, cal);
    cur = addDays(cur, 1);
  }
  throw new Error('Business calendar has no working days');
}

/** Inside business hours → unchanged; otherwise → the next opening time. */
export function alignToBusinessTime(t: Date, cal: BusinessCalendar): Date {
  const p = localParts(t, cal.tz);
  if (isBusinessDay(p, cal)) {
    const start = dayStart(p, cal);
    if (t < start) return start;
    if (t < dayEnd(p, cal)) return t;
  }
  return firstOpeningOnOrAfter(addDays(p, 1), cal);
}

/** Closing time of the (business) day containing `t`. */
export function businessDayEnd(t: Date, cal: BusinessCalendar): Date {
  return dayEnd(localParts(t, cal.tz), cal);
}

/** Opening time of the next business day after the day containing `t`. */
export function nextBusinessDayStart(t: Date, cal: BusinessCalendar): Date {
  return firstOpeningOnOrAfter(addDays(localParts(t, cal.tz), 1), cal);
}

/** Adds N business minutes to a start date, skipping nights, weekends and holidays. */
export function addBusinessMinutes(start: Date, minutes: number, cal: BusinessCalendar): Date {
  let remaining = minutes;
  let cursor = alignToBusinessTime(start, cal);
  while (remaining > 0) {
    const endOfDay = businessDayEnd(cursor, cal);
    const available = Math.floor((endOfDay.getTime() - cursor.getTime()) / MINUTE);
    if (remaining <= available) return new Date(cursor.getTime() + remaining * MINUTE);
    remaining -= available;
    cursor = nextBusinessDayStart(cursor, cal);
  }
  return cursor;
}

/** Business minutes elapsed between two instants (0 if `to` ≤ `from`). */
export function businessMinutesBetween(from: Date, to: Date, cal: BusinessCalendar): number {
  if (to <= from) return 0;
  let total = 0;
  let cursor = alignToBusinessTime(from, cal);
  for (let i = 0; i < MAX_DAY_SCAN * 2 && cursor < to; i++) {
    const end = businessDayEnd(cursor, cal);
    total += Math.min(end.getTime(), to.getTime()) - cursor.getTime();
    cursor = nextBusinessDayStart(cursor, cal);
  }
  return Math.floor(total / MINUTE);
}
