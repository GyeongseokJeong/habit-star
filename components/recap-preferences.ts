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
