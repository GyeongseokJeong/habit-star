import type { Operation } from "./domain";
import type { State } from "./repository";

/** Conflicted keys stay blocked; a user-selected resolution may still send. */
export function nextSendableOperation(state: State): Operation | undefined {
  const blocked = new Set(state.conflicts.filter(c => !c.resolved)
    .flatMap(c => c.operation.changes.map(x => x.key)));
  return state.outbox.find(o => o.conflictId || !o.changes.some(c => blocked.has(c.key)));
}

/** A scheduling hint only: the cold worker independently checks identity,
 * hydration, the queue and its lease. No idle polling or guest uploads. */
export function wantsBackgroundBackup(state: State, now = Date.now()): boolean {
  return state.hydrated === true && !state.importJournal &&
    !(state.importLock && state.importLock.until > now) &&
    state.sync?.phase !== "auth_required" &&
    !/auth_required|invalid_|operation_id_reused/.test(state.sync?.error ?? "") &&
    !!nextSendableOperation(state);
}
