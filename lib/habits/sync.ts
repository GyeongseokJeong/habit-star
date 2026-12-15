import type { SyncProgressPhase } from "./starlight-loading";
import { errorCode, failurePhase } from "./sync-status";
import { nextSendableOperation } from "./sync-queue";
export { nextSendableOperation } from "./sync-queue";
import type { SupabaseClient } from "@supabase/supabase-js";
import { canUseOfflineVerifiedSession } from "../supabase/offline-auth";
import { LocalRepository, type State } from "./repository";
import { WEEKLY, mergeFacts, validFacts } from "./weekly";
import { type Entity, type Operation, type Conflict, same, type Payload, anytimeScheduleConflict, scheduleFields } from "./domain";
import { mergeOwnedCollectionIds } from "../constellation/collection-choice-policy";
import { COLLECTION_OWNER, COLLECTION_PEAK, COLLECTION_OWNED } from "../constellation/collection-attribution";

/** Immutable first server-committed owner and earned milestone win over a
 * stale local operation. Other day fields use the existing overlay rules. */
function preserveCommittedDayMetadata(data: Payload, remote?: Entity): Payload {
  if (remote?.kind === "days" && remote.data[WEEKLY]) data[WEEKLY] = mergeFacts(remote.data[WEEKLY], data[WEEKLY]);
  if (!remote || remote.kind !== "days" || remote.deleted || remote.version <= 0) return data;
  if (typeof remote.data[COLLECTION_OWNER] === "string") data[COLLECTION_OWNER] = remote.data[COLLECTION_OWNER];
  const remotePeak = remote.data[COLLECTION_PEAK], localPeak = data[COLLECTION_PEAK];
  if (typeof remotePeak === "number") data[COLLECTION_PEAK] = Math.max(remotePeak, typeof localPeak === "number" ? localPeak : 0);
  return data;
}
export type SyncResult =
  | { status: "applied"; entities: Entity[]; revision: number }
  | { status: "conflict"; conflict: Conflict };
export type PullResult = {
  entities: Entity[];
  cursor: number;
  conflicts: Conflict[];
  /** Additive wire field; older servers omit it before the migration. */
  collectionOwnedIds?: string[];
};
export interface CloudTransport {
  prepare?(): Promise<string>;
  apply(op: Operation): Promise<SyncResult>;
  pull(cursor: number): Promise<PullResult>;
}
type TransportClient = Pick<SupabaseClient, "rpc"> & {
  auth: Pick<SupabaseClient["auth"], "getSession" | "getUser">;
};
export class SupabaseTransport implements CloudTransport {
  constructor(
    private client: TransportClient,
    private userId: string,
    private onAuthRejected?: () => void,
    private requestGuard?: () => void,
  ) {}
  private rejectAuth(): never {
    this.onAuthRejected?.();
    throw Error("auth_required");
  }
  async rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    this.requestGuard?.();
    const {
      data: { session },
      error: sessionError,
    } = await this.client.auth.getSession();
    if (canUseOfflineVerifiedSession(sessionError)) throw Error("network_unavailable");
    if (sessionError || !session) this.rejectAuth();
    this.requestGuard?.();
    // Verify this exact token, then pin it on the RPC. The global session can change
    // between awaits (another tab/login); it must never redirect A's command to B.
    const {
      data: { user },
      error: authError,
    } = await this.client.auth.getUser(session.access_token);
    if (canUseOfflineVerifiedSession(authError))
      throw Error(authError?.status && authError.status >= 500 ? "sync_server_error" : "network_unavailable");
    if (authError || user?.id !== this.userId || !user.email_confirmed_at)
      this.rejectAuth();
    this.requestGuard?.();
    const { data, error, status } = await this.client
      .rpc(name, args)
      .setHeader("Authorization", `Bearer ${session.access_token}`);
    if (error) {
      if (error.message.includes("auth_required")) this.rejectAuth();
      // A pinned token may expire between successful getUser and PostgREST.
      // Re-verify on a later Android attempt; do not revoke local access from
      // a bare gateway 401. Keep the established web error contract.
      if (status === 401) throw Error(this.requestGuard ? "sync_auth_retry" : "auth_required");
      // The PostgREST builder reports fetch/timeout errors with status 0.
      // Keep transient transport and throttling separate from a bad operation.
      if (status === 0) throw Error("network_unavailable");
      if (status === 429) throw Error("sync_rate_limited");
      if (status >= 500) throw Error("sync_server_error");
      throw Error(error.message);
    }
    return data as T;
  }
  prepare() {
    return this.rpc<string>("initialize_profile", {
      p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  }
  apply(op: Operation) {
    const weekly = op.changes.some(c => c.kind === "days" && c.data[WEEKLY]);
    return this.rpc<SyncResult>(weekly ? "apply_weekly_operation" : "apply_operation", { p_operation: op });
  }
  async pull(cursor: number): Promise<PullResult> {
    type Page = PullResult & {
      snapshot: string | null;
      next_offset: number | null;
    };
    const first = await this.rpc<Page>("pull_changes", { p_cursor: cursor });
    let page = first;
    const entities: Entity[] = [];
    // Never advance the durable cursor with rows from two different snapshots.
    // The server slices the snapshot by entity count, including repeated keys.
    for (;;) {
      if (!page || !Number.isSafeInteger(page.cursor) || page.cursor < Math.max(cursor, 0) ||
          page.cursor !== first.cursor || page.snapshot !== first.snapshot ||
          !Array.isArray(page.entities) || !Array.isArray(page.conflicts) ||
          (!page.entities.length && (entities.length || page.next_offset !== null)))
        throw Error("invalid_sync_snapshot");
      entities.push(...page.entities);
      if (page.next_offset === null)
        return { entities, cursor: page.cursor, conflicts: page.conflicts, collectionOwnedIds: page.collectionOwnedIds };
      if (!page.snapshot || typeof page.snapshot !== "string" || page.next_offset !== entities.length)
        throw Error("invalid_sync_snapshot");
      try {
        page = await this.rpc<Page>("pull_changes", {
          p_cursor: cursor, p_snapshot: first.snapshot, p_offset: entities.length,
        });
      } catch (error) {
        // A later bounded attempt starts at the unchanged durable cursor.
        // Never resume an expired snapshot or loop inside the same job.
        if (errorCode(error) === "snapshot_expired") throw Error("sync_deferred");
        throw error;
      }
    }
  }
}
export function reconcileCollectionOwnership(state: State, incoming?: string[]) {
  if (incoming !== undefined) state.collectionOwnedIds = mergeOwnedCollectionIds(state.collectionOwnedIds, incoming);
}
export function reconcileConflicts(state: State, incoming: Conflict[]) {
  const all = new Map(state.conflicts.map((c) => [c.id, c]));
  for (const c of incoming) all.set(c.id, c);
  state.conflicts = [...all.values()];
}
export function overlay(state: State, rows: Entity[]) {
  const committedRows = new Map(rows.map(row => [row.key, row]));
  for (const row of rows) {
    if (row.kind === "days" && WEEKLY in row.data && !validFacts(row.data[WEEKLY], row.day))
      throw Error("invalid_weekly_snapshot");
    const prior = state.entities[row.key];
    if (!prior || row.version >= prior.version) state.entities[row.key] = row;
  }
  for (const op of state.outbox)
    for (const c of op.changes) {
      const remote = state.entities[c.key],
        data = { ...remote?.data, ...c.data };
      // Keep remote unrelated fields while projecting only the user's changes.
      if (c.base && remote) {
        for (const k of Object.keys(c.base.data))
          if (same(c.base.data[k], c.data[k])) data[k] = remote.data[k];
        // During a failed or interrupted pull, render the complete local
        // schedule until the server can resolve the original operation.
        if (c.kind !== "days" && anytimeScheduleConflict(c.base.data, c.data, remote.data)) {
          for (const key of scheduleFields) {
            if (Object.hasOwn(c.data, key)) data[key] = c.data[key];
            else delete data[key];
          }
        }
      }
      state.entities[c.key] = {
        key: c.key,
        kind: c.kind,
        id: c.id,
        day: c.day,
        data: preserveCommittedDayMetadata(data, committedRows.get(c.key) ?? remote),
        version: remote?.version ?? 0,
        deleted: c.deleted,
      };
    }
  for (const conflict of state.conflicts.filter(
    (c) => !c.resolved && !state.outbox.some((op) => op.conflictId === c.id),
  ))
    for (const c of conflict.operation.changes)
      state.entities[c.key] = {
        key: c.key,
        kind: c.kind,
        id: c.id,
        day: c.day,
        data: preserveCommittedDayMetadata({ ...c.data }, committedRows.get(c.key)),
        deleted: c.deleted,
        version: c.base?.version ?? 0,
      };
}
export function acknowledge(state: State, op: Operation, result: SyncResult) {
  state.outbox = state.outbox.filter((o) => o.id !== op.id);
  if (op.conflictId) {
    const resolved = state.conflicts.find((c) => c.id === op.conflictId);
    if (resolved) resolved.resolved = true;
  }
  if (result.status === "conflict") {
    if (!state.conflicts.some((c) => c.id === result.conflict.id))
      state.conflicts.push(result.conflict);
    // Later edits touching a conflict stay durable but must not bypass its resolution.
    overlay(state, result.conflict.remote);
    return;
  }
  for (const c of op.changes) {
    if (c.kind !== "days" || !c.data[WEEKLY]) continue;
    const received = result.entities.find(r => r.key === c.key)?.data[WEEKLY] as Payload | undefined;
    if (!received || !Object.entries(c.data[WEEKLY] as Payload).every(([k,v]) => same(received[k],v)))
      throw Error("weekly_ack_incomplete");
  }
  const current = new Map(result.entities.map((e) => [e.key, e]));
  for (const pending of state.outbox)
    for (const c of pending.changes) {
      const row = current.get(c.key);
      if (!row) continue;
      if (c.kind !== "days" && c.base && anytimeScheduleConflict(c.base.data, c.data, row.data)) {
        // A previous edit's ACK may already contain another device's change.
        // Keep this change and its successors based on the original version
        // so apply_operation can detect the conflict instead of overwriting it.
        current.delete(c.key);
        continue;
      }
      const data = { ...row.data };
      for (const k of Object.keys(c.data))
        if (!c.base || !same(c.base.data[k], c.data[k])) data[k] = c.data[k];
      c.base = structuredClone(row);
      c.data = preserveCommittedDayMetadata(data, row);
      current.set(c.key, { ...row, data: c.data, deleted: c.deleted });
    }
  overlay(state, result.entities);
}
type EngineOptions = {
  /** Android hydrated idle sessions only: initial hydration and all sent
   * operations still require the full existing final-pull contract. */
  singlePullWhenIdle?: boolean;
  active?: () => boolean;
  /** Smaller bounded detached jobs may leave the rest in the durable queue. */
  maxOperations?: number;
  /** Re-evaluate detached-job eligibility after acquiring the shared lock. */
  canStart?: (state: State) => boolean;
};
export class SyncEngine {
  private stopped = false;
  constructor(
    private repo: LocalRepository,
    private cloud: CloudTransport,
    private options: EngineOptions = {},
  ) {}
  stop() {
    this.stopped = true;
  }
  private active() {
    return !this.stopped && (this.options.active?.() ?? true);
  }
  private mutate(fn: (state: State) => void) {
    return this.repo.mutate(state => {
      if (!this.active()) throw Error("account_changed");
      fn(state);
    });
  }
  async run(onProgress?: (phase: SyncProgressPhase) => void) {
    // A presentation observer cannot change the transport or durable outcome.
    const report = (phase: SyncProgressPhase) => {
      if (!this.active()) return;
      try { onProgress?.(phase); } catch {}
    };
    const attemptId = crypto.randomUUID();
    const work = async () => {
      if (!this.active()) return;
      const canStart = this.options.canStart;
      const opening = canStart ? await this.repo.state() : undefined;
      if (canStart && opening && !canStart(opening))
        return { status: "skipped" as const };
      // A detached settlement-only job already has a verified profile from
      // the acknowledged operation. Only retrieve the missing final delta.
      const settleOnly = opening?.sync?.finalPullPending === true && !nextSendableOperation(opening);
      try {
        await this.mutate((s) => {
          s.sync = {
            ...s.sync,
            phase: "syncing",
            attemptId,
            lastAttemptAt: new Date().toISOString(),
            error: undefined,
          };
        });
        // Pull before sending, but preserve original operation bases for CAS.
        if (!settleOnly && this.cloud.prepare) {
          report("checking-account");
          const timezone = await this.cloud.prepare();
          if (!this.active()) return;
          await this.mutate((s) => {
            s.timezone = timezone;
          });
        }
        const state = await this.repo.state();
        if (!this.active()) return;
        report("fetching");
        const pulled = await this.cloud.pull(
          // Cursor zero also means a restored cache requires a full snapshot.
          state.cursor === 0 ? -1 : state.cursor,
        );
        if (!this.active()) return;
        report("saving");
        await this.mutate((s) => {
          s.hydrated = true;
          reconcileConflicts(s, pulled.conflicts);
          overlay(s, pulled.entities);
          reconcileCollectionOwnership(s, pulled.collectionOwnedIds);
          s.cursor = Math.max(s.cursor, pulled.cursor);
        });
        let sent = false;
        for (let i = 0; !settleOnly && i < Math.min(100, this.options.maxOperations ?? 100) && this.active(); i++) {
          const s = await this.repo.state();
          if (!this.active()) return;
          const op = nextSendableOperation(s);
          if (!op) break;
          sent = true;
          report("syncing");
          let result: SyncResult;
          try {
            result = await this.cloud.apply(op);
          } catch (error) {
            if (
              !op.conflictId ||
              errorCode(error) !== "conflict_already_resolved"
            )
              throw error;
            // Preserve this device's choice if another device already resolved it.
            if (!this.active()) return;
            report("fetching");
            const snapshot = await this.cloud.pull(-1);
            if (!this.active()) return;
            if (
              !snapshot.conflicts.some(
                (c) => c.id === op.conflictId && c.resolved,
              )
            )
              throw error;
            report("saving");
            await this.mutate((s) => {
              const index = s.outbox.findIndex((o) => o.id === op.id);
              if (index < 0) return;
              const { conflictId, ...original } = s.outbox[index];
              s.outbox[index] = {
                ...original,
                id: crypto.randomUUID(),
                supersedesOperationId: op.id,
              };
              reconcileConflicts(s, snapshot.conflicts);
              overlay(s, snapshot.entities);
              reconcileCollectionOwnership(s, snapshot.collectionOwnedIds);
              s.cursor = Math.max(s.cursor, snapshot.cursor);
            });
            continue;
          }
          if (!this.active()) return;
          await this.mutate((s) => {
            // ACK and the obligation to reconcile server cursor/conflicts
            // must survive interruption together, in the same transaction.
            acknowledge(s, op, result);
            s.sync = { phase:"syncing", ...s.sync, finalPullPending:true };
          });
        }
        if (!this.active()) return;
        const latest = await this.repo.state();
        if (!this.active()) return;
        const skipFinalPull = settleOnly || (this.options.singlePullWhenIdle && state.hydrated && !sent);
        if (!skipFinalPull) report("fetching");
        const delta = skipFinalPull ? null : await this.cloud.pull(latest.cursor);
        if (!this.active()) return;
        report("saving");
        await this.mutate((s) => {
          if (delta) {
            reconcileConflicts(s, delta.conflicts);
            overlay(s, delta.entities);
            reconcileCollectionOwnership(s, delta.collectionOwnedIds);
            s.cursor = Math.max(s.cursor, delta.cursor);
          }
          if (s.sync?.attemptId === attemptId) {
            // Clear only in the completion transaction after a successful
            // post-ACK pull (the initial pull suffices for settlement-only).
            delete s.sync.finalPullPending;
            const pending =
              s.outbox.length > 0 ||
              s.conflicts.some((c) => !c.resolved) ||
              !!s.importJournal;
            s.sync = {
              ...s.sync,
              phase: pending ? "waiting" : "succeeded",
              error: undefined,
              ...(!pending
                ? {
                    lastSuccessAt: new Date().toISOString(),
                    lastSuccessLocalRevision: s.localRevision ?? 0,
                    lastSuccessCursor: s.cursor,
                  }
                : {}),
            };
          }
        });
        return { status: "completed" as const };
      } catch (error) {
        if (!this.active()) return;
        await this.mutate((s) => {
            if (s.sync?.attemptId === attemptId)
              s.sync = {
                ...s.sync,
                phase: failurePhase(error),
                error: errorCode(error),
              };
          });
        throw error;
      }
    };
    if (typeof navigator !== "undefined" && navigator.locks)
      return navigator.locks.request(
        `sync:${this.repo.scope}`,
        { ifAvailable: true },
        (lock) => (lock ? work() : { status: "skipped" as const }),
      );
    // Server idempotency protects duplicate workers on older browsers.
    return work();
  }
}
export type ImportOutcome =
  { status: "applied" } | { status: "conflict"; conflict: Conflict };
export type ImportTransport = Pick<SupabaseTransport, "rpc" | "pull">;
/** A failure of the import workflow, not an IndexedDB read/write failure.
 * Keep the original message used by retry/auth classification.
 */
export class ImportWorkflowError extends Error {}

async function importRemote<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request();
  } catch (error) {
    throw new ImportWorkflowError(errorCode(error), { cause: error });
  }
}
export async function importGuest(
  guest: LocalRepository,
  member: LocalRepository,
  cloud: ImportTransport,
  active: () => boolean = () => true,
): Promise<ImportOutcome> {
  const importTransport: ImportTransport = {
    rpc: <T>(name: string, args: Record<string, unknown>) =>
      importRemote(() => cloud.rpc<T>(name, args)),
    pull: (cursor: number) => importRemote(() => cloud.pull(cursor)),
  };
  const run = () => performImport(guest, member, importTransport, active);
  // Import verification and the normal sync loop share the same account lock.
  if (typeof navigator !== "undefined" && navigator.locks)
    return navigator.locks.request(`sync:${member.scope}`, run);
  return run();
}
async function performImport(
  guest: LocalRepository,
  member: LocalRepository,
  cloud: ImportTransport,
  active: () => boolean = () => true,
): Promise<ImportOutcome> {
  const assertActive = () => {
    if (!active()) throw Error("account_changed");
  };
  const owner = crypto.randomUUID();
  assertActive();
  await guest.mutate((s) => {
    if (s.importLock && s.importLock.until > Date.now())
      throw new ImportWorkflowError("다른 창에서 기록을 이전하고 있어요.");
    s.importLock = { owner, until: Date.now() + 60000 };
  });
  try {
    return await importGuestUnlocked(guest, member, cloud, assertActive, owner);
  } catch (error) {
    if (active())
      await member.mutate((s) => {
        if (s.importJournal) {
          s.importJournal.phase =
            failurePhase(error) === "auth_required"
              ? "auth_required"
              : "failed";
          s.importJournal.error = errorCode(error);
          s.sync = {
            ...s.sync,
            phase: failurePhase(error),
            error: errorCode(error),
          };
        }
      });
    throw error;
  } finally {
    await guest.mutate((s) => {
      if (s.importLock?.owner === owner) delete s.importLock;
    });
  }
}
async function importGuestUnlocked(
  guest: LocalRepository,
  member: LocalRepository,
  cloud: ImportTransport,
  assertActive: () => void,
  owner: string,
): Promise<ImportOutcome> {
  const source = await guest.state();
  assertActive();
  if (source.migration?.issues.length && !source.recoveryAcknowledged)
    throw new ImportWorkflowError("복구 항목을 먼저 백업·확인해주세요.");
  if (Object.values(source.entities).some(e => e.kind === "days" && e.data[WEEKLY])) {
    if (await cloud.rpc<number>("weekly_version", {}) !== 1) throw Error("weekly_unsupported");
    assertActive();
  }
  let journal = (await member.state()).importJournal;
  if (!journal) {
    const items = Object.values(source.entities).filter(
      (e) => e.kind !== "days" || !e.deleted,
    );
    const hash = await sha256(JSON.stringify(items));
    assertActive();
    const id = await cloud.rpc<string>("begin_import", {
      p_source: source.migration?.backup.sourceId ?? guest.scope,
      p_hash: hash,
      p_total: items.length,
    });
    assertActive();
    journal = { id, hash, items, phase: "staging" };
    await member.mutate((s) => {
      s.importJournal = journal;
    });
  }
  const frozen = journal;
  assertActive();
  await member.mutate((s) => {
    if (s.importJournal) {
      s.importJournal.phase = "staging";
      delete s.importJournal.error;
    }
  });
  for (let i = 0; i < frozen.items.length; i += 200) {
    assertActive();
    await guest.mutate((s) => {
      if (s.importLock?.owner !== owner || s.importLock.until <= Date.now())
        throw new ImportWorkflowError("import_lease_lost");
      s.importLock.until = Date.now() + 60000;
    });
    await cloud.rpc("stage_import", {
      p_batch: frozen.id,
      p_chunk: i / 200,
      p_items: frozen.items.slice(i, i + 200),
    });
  }
  assertActive();
  const result = await cloud.rpc<SyncResult & { verified?: boolean }>(
    "commit_import",
    { p_batch: frozen.id, p_content: JSON.stringify(frozen.items) },
  );
  assertActive();
  if (result.status === "conflict") {
    await member.mutate((s) => {
      if (!s.conflicts.some((c) => c.id === result.conflict.id))
        s.conflicts.push(result.conflict);
      if (s.importJournal) s.importJournal.phase = "conflict";
      // Legacy clients could have marked this same hash successful before verification.
      if (s.imported === frozen.hash && !s.importReceipt) delete s.imported;
      overlay(s, result.conflict.remote);
    });
    return result;
  }
  if (result.status !== "applied" || result.verified !== true)
    throw new ImportWorkflowError("import_verification_failed");
  await member.mutate((s) => {
    if (s.importJournal) s.importJournal.phase = "verifying";
  });
  const snapshot = await cloud.pull(-1);
  assertActive();
  const ownedProof = [...new Set(frozen.items.filter(e => e.kind === "days" && !e.deleted)
    .flatMap(e => Array.isArray(e.data[COLLECTION_OWNED]) ? e.data[COLLECTION_OWNED] as string[] : []))];
  if (ownedProof.some(id => !snapshot.collectionOwnedIds?.includes(id)))
    throw new ImportWorkflowError("import_verification_collection_ownership");
  const rows = new Map(snapshot.entities.map((e) => [e.key, e]));
  if (
    snapshot.cursor < result.revision ||
    result.entities.length !== frozen.items.length
  )
    throw new ImportWorkflowError("import_verification_failed");
  const sourceKeys = new Set(frozen.items.map((e) => e.key));
  if (
    new Set(result.entities.map((e) => e.key)).size !== frozen.items.length ||
    result.entities.some((e) => !sourceKeys.has(e.key))
  )
    throw new ImportWorkflowError("import_verification_failed");
  for (const expected of result.entities) {
    const actual = rows.get(expected.key);
    if (
      !actual ||
      actual.version < expected.version ||
      (actual.version === expected.version &&
        (!same(actual.data, expected.data) ||
          actual.deleted !== expected.deleted))
    )
      throw new ImportWorkflowError("import_verification_failed");
  }
  await member.mutate((s) => {
    // No async work inside this transaction: equality and success are committed atomically.
    const importedKeys = new Set(frozen.items.map((e) => e.key));
    reconcileConflicts(s, snapshot.conflicts);
    if (
      s.outbox.some((op) => op.changes.some((c) => importedKeys.has(c.key))) ||
      s.conflicts.some(
        (c) =>
          !c.resolved &&
          c.operation.changes.some((x) => importedKeys.has(x.key)),
      )
    )
      throw new ImportWorkflowError("import_verification_pending");
    overlay(s, snapshot.entities);
    reconcileCollectionOwnership(s, snapshot.collectionOwnedIds);
    for (const expected of result.entities) {
      const actual = rows.get(expected.key)!;
      if (!same(s.entities[actual.key], actual))
        throw new ImportWorkflowError("import_verification_failed");
    }
    s.cursor = Math.max(s.cursor, snapshot.cursor);
    s.hydrated = true;
    s.imported = frozen.hash;
    s.importReceipt = {
      batchId: frozen.id,
      hash: frozen.hash,
      cursor: snapshot.cursor,
      verifiedAt: new Date().toISOString(),
    };
    delete s.importJournal;
    s.localRevision = (s.localRevision ?? 0) + 1;
    const pending = s.outbox.length || s.conflicts.some((c) => !c.resolved);
    s.sync = {
      ...s.sync,
      phase: pending ? "waiting" : "succeeded",
      ...(!pending
        ? {
            lastSuccessAt: new Date().toISOString(),
            lastSuccessLocalRevision: s.localRevision,
            lastSuccessCursor: s.cursor,
          }
        : {}),
    };
  });
  return { status: "applied" };
}
export async function sha256(s: string) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}
