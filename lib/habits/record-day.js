/** A habit day starts at 05:00 in the account (member) or device (guest) zone.
 * Calendar dates remain civil dates; never reinterpret persisted day keys. */
export const RECORD_DAY_START_HOUR = 5;

// Reuse only explicit zones. Device-local dates must follow changes to the OS zone.
let cachedZone;
let cachedFormatter;

export function zonedParts(date, timeZone) {
  if (!timeZone) return {
    year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate(),
    hour: date.getHours(), minute: date.getMinutes(), second: date.getSeconds(),
  };
  if (!cachedFormatter || cachedZone !== timeZone) {
    cachedFormatter = new Intl.DateTimeFormat("en-GB", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    });
    cachedZone = timeZone;
  }
  const parts = cachedFormatter.formatToParts(date);
  return Object.fromEntries(parts.filter(p => p.type !== "literal").map(p => [p.type, Number(p.value)]));
}

function key(parts) {
  return [parts.year, parts.month, parts.day].map((n, i) => String(n).padStart(i === 0 ? 4 : 2, "0")).join("-");
}

export function calendarDayKey(date, timeZone) {
  return key(zonedParts(date, timeZone));
}

/** Use calendar arithmetic, not elapsed hours (DST and month/year boundaries). */
export function addCalendarDays(day, delta) {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

export function recordDayKey(date, timeZone) {
  const parts = zonedParts(date, timeZone);
  const day = key(parts);
  return parts.hour < RECORD_DAY_START_HOUR ? addCalendarDays(day, -1) : day;
}

/** Clock order within one habit day: 01:00 follows 23:00. */
export function recordClockMinutes(time) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return NaN;
  const [hour, minute] = time.split(":").map(Number);
  return (hour < RECORD_DAY_START_HOUR ? hour + 24 : hour) * 60 + minute;
}
