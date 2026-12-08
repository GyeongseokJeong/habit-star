import { isBaseCollectionId, isEarnedCollectionId } from "./collections";

/** Earn the first permanent choice at 600 committed starlight points,
 * then one more every 200 points. This is
 * collection access, not a spendable balance and not the current growth Stage. */
export const COLLECTION_FIRST_CHOICE_POINTS = 600;
export const COLLECTION_CHOICE_INTERVAL = 200;

/** Scope-specific logical state. Persistence, account authorization, release
 * gating and concurrent claim reconciliation belong to the future repository
 * adapter; this pure reducer never writes records or switches the theme. */
export type CollectionChoiceState = Readonly<{
  highestCommittedPoints: number;
  ownedEarnedIds: readonly string[];
}>;

export function initialCollectionChoiceState(): CollectionChoiceState {
  return { highestCommittedPoints: 0, ownedEarnedIds: [] };
}

function validPoints(points: number): number {
  if (!Number.isSafeInteger(points) || points < 0) throw new RangeError("Invalid collection choice points");
  return points;
}

function earnedIds(ids: readonly string[]): string[] {
  // Count even previously acquired IDs no longer in this version's catalog:
  // temporary artwork unavailability must not free an additional choice.
  const distinct = new Set<string>();
  for (const id of ids) {
    if (typeof id !== "string" || !/^[a-z][a-z0-9-]{0,63}$/.test(id)) throw new Error("Invalid collection ID");
    if (!isBaseCollectionId(id)) distinct.add(id);
  }
  return [...distinct];
}

/** Only call with growth recalculated from a successfully persisted, valid
 * snapshot of the same scope, never optimistic overrides or another account. */
export function observeCommittedCollectionPoints(state: CollectionChoiceState, points: number): CollectionChoiceState {
  return {
    highestCommittedPoints: Math.max(validPoints(state.highestCommittedPoints), validPoints(points)),
    ownedEarnedIds: earnedIds(state.ownedEarnedIds),
  };
}

export function collectionChoiceStatus(state: CollectionChoiceState) {
  const highest = validPoints(state.highestCommittedPoints);
  const earnedChoices = highest < COLLECTION_FIRST_CHOICE_POINTS ? 0
    : 1 + Math.floor((highest - COLLECTION_FIRST_CHOICE_POINTS) / COLLECTION_CHOICE_INTERVAL);
  const usedChoices = earnedIds(state.ownedEarnedIds).length;
  const availableChoices = Math.max(0, earnedChoices - usedChoices);
  const next = COLLECTION_FIRST_CHOICE_POINTS + Math.max(earnedChoices, usedChoices) * COLLECTION_CHOICE_INTERVAL;
  return {
    earnedChoices, usedChoices, availableChoices,
    nextChoiceAt: Number.isSafeInteger(next) ? next : null,
  };
}

export type CollectionClaimResult = Readonly<{
  status: "claimed" | "already-owned" | "not-released" | "no-choice";
  state: CollectionChoiceState;
}>;

/** A deliberate choice, not a grant triggered by adding artwork or reaching a
 * milestone. releasedIds must be the explicit, approved release allowlist for
 * this app version, not the art registry. Commit the result before showing
 * acquisition; the future persistence adapter must re-read inside its write
 * transaction and ensure scope isolation and idempotency. */
export function claimReleasedCollection(
  state: CollectionChoiceState,
  id: string,
  releasedIds: readonly string[],
): CollectionClaimResult {
  const status = collectionChoiceStatus(state);
  const owned = earnedIds(state.ownedEarnedIds);
  if (isBaseCollectionId(id) || owned.includes(id)) return { status: "already-owned", state };
  if (!isEarnedCollectionId(id) || !releasedIds.includes(id)) return { status: "not-released", state };
  if (status.availableChoices === 0) return { status: "no-choice", state };
  return { status: "claimed", state: { highestCommittedPoints: state.highestCommittedPoints, ownedEarnedIds: [...owned, id] } };
}


/** Only a persisted, valid server response may extend member ownership. */
export function mergeOwnedCollectionIds(previous: readonly string[] = [], incoming: unknown): string[] {
  if (!Array.isArray(incoming) || !incoming.every(isEarnedCollectionId)) throw Error("invalid_collection_ownership");
  return [...new Set([...previous, ...incoming])].sort();
}
