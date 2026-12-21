export const seenKey = (scope: string, period: string) =>
  "byeolharu_recap_seen_v1:" + scope + ":" + period;
export const sessionSeen = new Set<string>();
export function seen(key: string) {
  try {
    return sessionSeen.has(key) || localStorage.getItem(key) === "1";
  } catch {
    return sessionSeen.has(key);
  }
}

export type CalendarReturn = {
  scope: string;
  recordMonth: string;
  hintUntil: number;
};
export function rememberOpen(key: string) {
  sessionSeen.add(key);
  try {
    localStorage.setItem(key, "1");
  } catch {
    /* In-memory fallback if device storage is unavailable. */
  }
}
export function calendarReturn(scope: string, day: string): CalendarReturn {
  const key = "byeolharu_recap_archive_help_v1:" + scope;
  const hintUntil = seen(key) ? 0 : Date.now() + 4500;
  rememberOpen(key);
  return { scope, recordMonth: day.slice(0, 7), hintUntil };
}
