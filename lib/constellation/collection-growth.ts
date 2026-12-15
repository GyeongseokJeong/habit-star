import { view, type Entity } from "../habits/domain";
import type { Snapshot, State } from "../habits/repository";
import { isBaseCollectionId } from "./collections";
import { calculateConstellationGrowth, isFreshGuestDemo } from "./growth";
import { COLLECTION_SELECTION } from "./collection-attribution";
import { COLLECTION_FIRST_CHOICE_POINTS, COLLECTION_CHOICE_INTERVAL } from "./collection-choice-policy";

export * from "./collection-attribution";

/** Only genuine new installations are offered the first choice, not existing
 * accounts, migrated legacy records, or a restored guest backup. */
export function needsFirstCollectionChoice(snapshot: Snapshot, member: boolean): boolean {
  return !member && snapshot.state.constellationFirstChoicePending === true &&
    isFreshGuestDemo(snapshot.state) && !snapshot.state.hasUserEdits &&
    !Object.values(snapshot.state.entities).some(row => row.kind === "days" && !row.deleted &&
      typeof row.data[COLLECTION_SELECTION] === "string" && isBaseCollectionId(row.data[COLLECTION_SELECTION])) &&
    calculateConstellationGrowth(snapshot).totalPoints === 0;
}

/** Small single-day projection used inside the same transaction as practice. */
export function dayGrowth(state: State, day: string, rows?: Entity[]): number {
  return calculateConstellationGrowth({
    day, habits: view(rows ?? Object.values(state.entities), day), history: {}, state,
  }).totalPoints;
}

/** Calculate only when a scope could physically have reached a milestone.
 * Group entry rows once instead of scanning every entity once per date. */
export function committedCollectionMilestone(state: State): number {
  const rows = Object.values(state.entities);
  const days = rows.filter(row => row.kind === "days" && !row.deleted);
  if (days.length * 3 + days.filter(row => row.data.weeklyV1 && new Date(row.day + "T12:00Z").getUTCDay() === 0).length * 3 < COLLECTION_FIRST_CHOICE_POINTS) return 0;
  const groups = new Map<string, Entity[]>();
  for (const row of rows) {
    if (row.kind !== "habit_entries" || row.deleted) continue;
    const group = groups.get(row.day);
    if (group) group.push(row); else groups.set(row.day, [row]);
  }
  const history = Object.fromEntries(days.map(row => [row.day, view(groups.get(row.day) ?? [], row.day)]));
  const total = calculateConstellationGrowth({ state, day: "", history, habits: [] }).totalPoints;
  return total < COLLECTION_FIRST_CHOICE_POINTS ? 0 : COLLECTION_FIRST_CHOICE_POINTS +
    Math.floor((total - COLLECTION_FIRST_CHOICE_POINTS) / COLLECTION_CHOICE_INTERVAL) * COLLECTION_CHOICE_INTERVAL;
}
