import type { Operation } from "./domain";
import type { State } from "./repository";

/** Conflicted keys stay blocked; a user-selected resolution may still send. */
export function nextSendableOperation(state: State): Operation | undefined {
  const blocked = new Set(state.conflicts.filter(c => !c.resolved)
    .flatMap(c => c.operation.changes.map(x => x.key)));
  return state.outbox.find(o => o.conflictId || !o.changes.some(c => blocked.has(c.key)));
}

/** The detached job may re-check the exact bearer after a transient gateway
 * 401, but never refresh it or treat explicit Auth rejection as retryable. */
export function isRetryableBackgroundSyncError(code: string): boolean {
  return ["network_unavailable","sync_server_error","sync_rate_limited","sync_deferred","sync_auth_retry"].includes(code);
}

/** A scheduling hint only: the cold worker independently checks identity,
 * hydration, the queue and its lease. No idle polling or guest uploads. */
export function wantsBackgroundBackup(state: State, now = Date.now()): boolean {
  return state.hydrated === true && !state.importJournal &&
    !(state.importLock && state.importLock.until > now) &&
    state.sync?.phase !== "auth_required" &&
    !/auth_required|invalid_|operation_id_reused/.test(state.sync?.error ?? "") &&
    // Unknown terminal failures require foreground action, not a periodic
    // maintenance -> worker -> projection refresh cycle.
    (state.sync?.phase !== "failed" || isRetryableBackgroundSyncError(state.sync.error ?? "")) &&
    (!!nextSendableOperation(state) || state.sync?.finalPullPending === true);
}
