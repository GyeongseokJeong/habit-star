import { entityKey, validDay } from "../habits/domain";
import type { Snapshot, State } from "../habits/repository";
import { DEFAULT_COLLECTION_ID, isOwnedCollectionId } from "./collections";
import type { ConstellationGrowth } from "./growth";

/** Day metadata travels with existing backup/Outbox/record-day entities.
 * Missing metadata predates independent growth: the original deer receives
 * those days, rather than guessing from an old unscoped device preference. */
export const COLLECTION_SELECTION = "constellationSelection";
export const COLLECTION_OWNER = "constellationOwner";
export const COLLECTION_PEAK = "constellationPeak";
/** Guest-only proof embedded in dated rows so explicit frozen record import
 * can transfer rights. Member entitlement uses the server-owned cache. */
export const COLLECTION_OWNED = "constellationOwnedIds";
type CollectionState = Pick<State, "entities" | "collectionOwnedIds">;

function collectionId(value: unknown, state: CollectionState): string | undefined {
  return typeof value === "string" && isOwnedCollectionId(value, state.collectionOwnedIds) ? value : undefined;
}

function dayMetadata(state: CollectionState, day: string) {
  const row = state.entities[entityKey("days", day, day)];
  return row && !row.deleted ? row.data : undefined;
}

function selectedOnOrBefore(state: CollectionState, day: string) {
  let selection = DEFAULT_COLLECTION_ID;
  let latest = "";
  for (const row of Object.values(state.entities)) {
    if (row.kind !== "days" || row.deleted || !validDay(row.day) || row.day > day || row.day <= latest) continue;
    const id = collectionId(row.data[COLLECTION_SELECTION], state);
    if (id) { selection = id; latest = row.day; }
  }
  return selection;
}

export function selectedCollectionId(state: CollectionState, day: string): string {
  return selectedOnOrBefore(state, day);
}

export function lockedCollectionId(state: CollectionState, day: string): string | undefined {
  return collectionId(dayMetadata(state, day)?.[COLLECTION_OWNER], state);
}

/** Group sorted growth days in one sweep; points are never duplicated. A
 * stored owner survives score reversal, selection changes and day rollover.
 * Missing owner on a legacy/older-client day follows the last dated selection. */
export function allocateCollectionGrowth(snapshot: Pick<Snapshot, "day" | "state">, growth: ConstellationGrowth, onEarned?: (day:string,owner:string)=>void) {
  const selections = Object.values(snapshot.state.entities)
    .filter(row => row.kind === "days" && !row.deleted && validDay(row.day) && collectionId(row.data[COLLECTION_SELECTION], snapshot.state))
    .sort((a, b) => a.day.localeCompare(b.day));
  const pointsByCollection: Record<string, number> = Object.create(null);
  let selection = DEFAULT_COLLECTION_ID;
  let index = 0;
  for (const day of growth.days) {
    while (index < selections.length && selections[index].day <= day.day) {
      selection = collectionId(selections[index++].data[COLLECTION_SELECTION], snapshot.state)!;
    }
    const owner = lockedCollectionId(snapshot.state, day.day) ?? selection;
    if(day.points>0)onEarned?.(day.day,owner);
    pointsByCollection[owner] = (pointsByCollection[owner] ?? 0) + day.points;
  }
  const selectedId = selectedCollectionId(snapshot.state, snapshot.day);
  const todayOwner = lockedCollectionId(snapshot.state, snapshot.day) ?? selectedId;
  return { selectedId, todayOwner, pointsByCollection, totalPoints: growth.totalPoints };
}


/** Permanent choice milestones, not a spendable balance. This only remembers
 * thresholds already reached; the actual growth total remains record-derived. */
export function storedCollectionPeak(state: CollectionState): number {
  let peak = 0;
  for (const row of Object.values(state.entities)) {
    const value = row.data[COLLECTION_PEAK];
    if (row.kind === "days" && !row.deleted && typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
      peak = Math.max(peak, value);
  }
  return peak;
}
