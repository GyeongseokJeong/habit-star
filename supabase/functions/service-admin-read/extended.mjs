// Shared wire semantics for the opt-in ADMIN-13~16 extension.
const keys = Object.freeze({
  byeolharu: ['syncedHabits','earnedCollections','unresolvedConflicts'],
  insaengbook: ['registeredBooks','nonemptyShelves','readingRecords','finishedRecords','shelfBooks'],
});
const exact = (v, names) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === names.length && names.every(k => Object.hasOwn(v,k));
const count = v => Number.isSafeInteger(v) && v >= 0;
export function validExtendedData(data, service, operation, asOf) {
  if (!Object.hasOwn(keys, service)) return false;
  if (operation === 'health') return exact(data,['database']) && data.database === 'reachable';
  if (operation !== 'metrics' || !exact(data,['population','period','metrics','signupDays']) || data.population !== 'current_non_anonymous_accounts' || data.period !== 'last_7_complete_kst_days' || !exact(data.metrics,keys[service]) || !keys[service].every(k => count(data.metrics[k])) || !Array.isArray(data.signupDays) || data.signupDays.length !== 7) return false;
  if (service === 'insaengbook' && (data.metrics.finishedRecords > data.metrics.readingRecords || data.metrics.shelfBooks > data.metrics.registeredBooks || data.metrics.nonemptyShelves > data.metrics.shelfBooks)) return false;
  const time = Date.parse(asOf);
  if (!Number.isFinite(time)) return false;
  const midnight = Math.floor((time + 9*3600000)/86400000)*86400000;
  return data.signupDays.every((day,i) => exact(day,['date','count']) && day.date === new Date(midnight-(7-i)*86400000).toISOString().slice(0,10) && count(day.count));
}
