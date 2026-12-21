export const seenKey = (scope: string, period: string) =>
  "byeolharu_recap_seen_v1:" + scope + ":" + period;
const sessionSeen = new Set<string>();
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

const tabs = new Map<string, boolean>();
const tabKey = (scope: string) => "byeolharu_recap_tab_v1:" + scope;
export function rememberTab(scope: string, annual: boolean) {
  tabs.set(scope, annual);
  try {
    localStorage.setItem(tabKey(scope), annual ? "year" : "month");
  } catch {
    /* Session only. */
  }
}
export function openAnnual(scope: string, fresh: string[]) {
  if (fresh.length) return fresh.some((period) => period.length === 4);
  if (tabs.has(scope)) return tabs.get(scope) === true;
  try {
    return localStorage.getItem(tabKey(scope)) === "year";
  } catch {
    return false;
  }
}
export function lastYear(today: string) {
  return String(Number(today.slice(0, 4)) - 1);
}
