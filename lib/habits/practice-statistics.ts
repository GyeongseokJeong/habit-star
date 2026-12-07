import { isFreshGuestDemo, isUnconfirmedDemoCompletion } from "../constellation/growth";
import type { History } from "./domain";
import type { State } from "./repository";

/**
 * Read-only history for actual practice statistics. Keep the demo cards in
 * the routine UI, but never treat an untouched prefilled completion as an
 * observation. Use the same provenance/confirmation rule as growth and
 * weekly reflection; do not filter by title, habit ID alone or membership.
 */
export function actualPracticeHistory(history: History, state: State | undefined): History {
  if (!state || !isFreshGuestDemo(state)) return history;

  const actual: History = {};
  for (const [day, records] of Object.entries(history)) {
    const observed = records.filter((habit) => !isUnconfirmedDemoCompletion(state, day, habit));
    // If every entry is an unconfirmed demo, the day has no observed
    // records (not a verified rest day). Preserve genuinely empty snapshots.
    if (records.length > 0 && observed.length === 0) continue;
    actual[day] = observed.length === records.length ? records : observed;
  }
  return actual;
}
