import { entityKey, validDay } from "../habits/domain";
import type { Snapshot, State } from "../habits/repository";
import { DEFAULT_COLLECTION_ID, isBaseCollectionId } from "./collections";
import type { ConstellationGrowth } from "./growth";

/** Day metadata travels with existing backup/Outbox/record-day entities.
 * Missing metadata predates independent growth: the original deer receives
 * those days, rather than guessing from an old unscoped device preference. */
export const COLLECTION_SELECTION = "constellationSelection";
export const COLLECTION_OWNER = "constellationOwner";
export const COLLECTION_PEAK = "constellationPeak";

function collectionId(value: unknown): string | undefined {
  return typeof value === "string" && isBaseCollectionId(value) ? value : undefined;
}

function dayMetadata(state: Pick<State, "entities">, day: string) {
  const row = state.entities[entityKey("days", day, day)];
  return row && !row.deleted ? row.data : undefined;
}

function selectedOnOrBefore(state: Pick<State, "entities">, day: string) {
  let selection = DEFAULT_COLLECTION_ID;
  let latest = "";
  for (const row of Object.values(state.entities)) {
    if (row.kind !== "days" || row.deleted || !validDay(row.day) || row.day > day || row.day <= latest) continue;
    const id = collectionId(row.data[COLLECTION_SELECTION]);
    if (id) { selection = id; latest = row.day; }
  }
  return selection;
}

export function selectedCollectionId(state: Pick<State, "entities">, day: string): string {
  return selectedOnOrBefore(state, day);
}

export function lockedCollectionId(state: Pick<State, "entities">, day: string): string | undefined {
  return collectionId(dayMetadata(state, day)?.[COLLECTION_OWNER]);
}

/** Group sorted growth days in one sweep; points are never duplicated. A
 * stored owner survives score reversal, selection changes and day rollover.
 * Missing owner on a legacy/older-client day follows the last dated selection. */
export function allocateCollectionGrowth(snapshot: Pick<Snapshot, "day" | "state">, growth: ConstellationGrowth) {
  const selections = Object.values(snapshot.state.entities)
    .filter(row => row.kind === "days" && !row.deleted && validDay(row.day) && collectionId(row.data[COLLECTION_SELECTION]))
    .sort((a, b) => a.day.localeCompare(b.day));
  const pointsByCollection: Record<string, number> = {};
  let selection = DEFAULT_COLLECTION_ID;
  let index = 0;
  for (const day of growth.days) {
    while (index < selections.length && selections[index].day <= day.day) {
      selection = collectionId(selections[index++].data[COLLECTION_SELECTION])!;
    }
    const owner = lockedCollectionId(snapshot.state, day.day) ?? selection;
    pointsByCollection[owner] = (pointsByCollection[owner] ?? 0) + day.points;
  }
  const selectedId = selectedCollectionId(snapshot.state, snapshot.day);
  const todayOwner = lockedCollectionId(snapshot.state, snapshot.day) ?? selectedId;
  return { selectedId, todayOwner, pointsByCollection, totalPoints: growth.totalPoints };
}


/** Permanent choice milestones, not a spendable balance. This only remembers
 * thresholds already reached; the actual growth total remains record-derived. */
export function storedCollectionPeak(state: Pick<State, "entities">): number {
  let peak = 0;
  for (const row of Object.values(state.entities)) {
    const value = row.data[COLLECTION_PEAK];
    if (row.kind === "days" && !row.deleted && typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
      peak = Math.max(peak, value);
  }
  return peak;
}
