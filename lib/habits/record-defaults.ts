// A cancelled daily check and an untouched day both have completed=false.
// Remember only the local choice for that record day. Never write a habit,
// memo, score or sync mutation to remember a form default.
export function dailyRecordDefaults(scope: string, day: string) {
  const key = "byeolharu_record_defaults:" + scope;
  const declined = new Set<string>();
  function read() {
    try {
      const cache = JSON.parse(localStorage.getItem(key) || "null");
      if (cache?.day === day && Array.isArray(cache.ids)) {
        for (const id of cache.ids)
          if (typeof id === "string") declined.add(id);
      }
    } catch {
      /* Memory-only when device preferences are unavailable. */
    }
  }
  return {
    declined(id: string) {
      read();
      return declined.has(id);
    },
    remember(id: string) {
      read();
      declined.add(id);
      try {
        localStorage.setItem(key, JSON.stringify({ day, ids: [...declined] }));
      } catch {
        /* A preference failure cannot invalidate a saved record. */
      }
    },
  };
}
