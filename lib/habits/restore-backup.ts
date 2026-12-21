import {restoreGuestArchive} from "./sealed-recap";
import { WEEKLY, validFacts, WeeklyBook } from "./weekly";
import { entityKey, isHabit, validDay, legacyKeys, type Entity, type Operation } from "./domain";
import type { State } from "./repository";
import { isEarnedCollectionId } from "../constellation/collections";
import { COLLECTION_OWNED } from "../constellation/collection-attribution";
const validOwnedIds = (v: unknown) => Array.isArray(v) && v.every(isEarnedCollectionId) && new Set(v).size === v.length;

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const uuid = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const nonnegative = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const time = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value));
const string = (value: unknown) => typeof value === "string";
const optional = (value: unknown, check: (value: unknown) => boolean) => value === undefined || check(value);
const unique = (values: unknown[]) => new Set(values).size === values.length;

function validEntity(value: unknown): value is Entity {
  if (!record(value)) return false;
  const e = value as unknown as Entity;
  if (!["habits", "habit_entries", "days"].includes(e.kind) ||
      typeof e.id !== "string" || typeof e.day !== "string" ||
      e.key !== entityKey(e.kind, e.id, e.day) || !record(e.data) ||
      typeof e.deleted !== "boolean" || !nonnegative(e.version)) return false;
  if (e.kind === "days") return validDay(e.day) && e.id === e.day && optional(e.data[WEEKLY], v => validFacts(v, e.day)) &&
    ["constellationSelection", "constellationOwner"].every(key => optional(e.data[key], v =>
      typeof v === "string" && /^[a-z][a-z0-9-]{0,63}$/.test(v))) &&
    optional(e.data.guestPeakInputs, v => record(v) && nonnegative(v.seq) && record(v.daily) &&
      Object.entries(v.daily).every(([k, n]) => /^habit_entries:\d{4}-\d{2}-\d{2}:/.test(k) && nonnegative(n) && (n as number) <= 3)) &&
    optional(e.data[COLLECTION_OWNED], validOwnedIds) &&
    optional(e.data.constellationPeak, v => nonnegative(v) && (v as number) >= 600 && (v as number) % 200 === 0);
  if (!uuid(e.id) || (e.kind === "habits" ? e.day !== "" : !validDay(e.day)) ||
      !nonnegative(e.data.position ?? 0) || (e.data.id !== undefined && e.data.id !== e.id)) return false;
  return isHabit({
    id: e.id, ...(e.kind === "habits" ? { completed: false, rating: 0, memo: "" } : {}),
    ...e.data, scheduledTime: e.data.scheduledTime ?? undefined,
  });
}

function validOperation(value: unknown): value is Operation {
  if (!record(value) || !uuid(value.id) ||
      !optional(value.conflictId, uuid) || !optional(value.supersedesOperationId, uuid) ||
      !optional(value.createdAt, time) || !Array.isArray(value.changes) || !value.changes.length)
    return false;
  return value.changes.every(c => record(c) &&
    validEntity({ ...c, version: 0 }) &&
    (c.base === null || (validEntity(c.base) && c.base.key === c.key)) &&
    optional(c.seed, v => typeof v === "boolean")) &&
    unique(value.changes.map(c => c.key));
}

function validMigration(value: unknown) {
  if (!record(value) || !record(value.backup)) return false;
  const { backup } = value;
  const raw = backup.raw;
  if (!record(raw) || !uuid(backup.sourceId) || !time(backup.capturedAt) ||
      !legacyKeys.every(key => raw[key] === null || typeof raw[key] === "string") ||
      !record(value.mapping) || !Object.values(value.mapping).every(uuid) ||
      !Array.isArray(value.entities) || !value.entities.every(validEntity) ||
      !Array.isArray(value.issues) || !value.issues.every(issue =>
        record(issue) && string(issue.path) && string(issue.reason))) return false;
  return true;
}

/** Validate untrusted JSON before any backup/restore side effect. Preserve
 * immutable operation IDs, bases, conflicts and source journals verbatim.
 * The caller still performs destination/scope guards inside the write tx.
 */
export function parseRestorableState(content: string, expectedScope: string): State {
  let parsed: unknown;
  try { parsed = JSON.parse(content); }
  catch { throw Error("JSON 백업 파일을 읽을 수 없습니다."); }
  if (!record(parsed) || (parsed.format !== "byeolharu-backup-v2" && parsed.format !== "byeolharu-backup-v3") || parsed.scope !== expectedScope)
    throw Error("같은 계정 또는 비회원 백업만 복원할 수 있어요.");
  const s = parsed.state;
  if (!record(s) || !record(s.entities) ||
      !Object.entries(s.entities).every(([key, e]) => validEntity(e) && key === e.key) ||
      !Array.isArray(s.outbox) || !s.outbox.every(validOperation) || !unique(s.outbox.map(op => op.id)) ||
      !Array.isArray(s.conflicts) || !s.conflicts.every(c => record(c) && uuid(c.id) &&
        typeof c.resolved === "boolean" && validOperation(c.operation) &&
        Array.isArray(c.remote) && c.remote.every(validEntity) && unique(c.remote.map(e => e.key))) ||
      !unique(s.conflicts.map(c => c.id)) ||
      !s.outbox.every(op => !op.conflictId || (s.conflicts as State["conflicts"]).some(c => c.id === op.conflictId)) ||
      !nonnegative(s.cursor) || typeof s.timezone !== "string")
    throw Error("잘못된 백업 기록 또는 명령 형식입니다.");
  try { new Intl.DateTimeFormat("en", { timeZone: s.timezone }).format(); }
  catch { throw Error("잘못된 백업 시간대입니다."); }
  const boolean = (v: unknown) => typeof v === "boolean";
  if (!optional(s.hydrated, boolean) || !optional(s.hasUserEdits, boolean) ||
      !optional(s.constellationFirstChoicePending, boolean) ||
      !optional(s.collectionOwnedIds, validOwnedIds) ||
      !optional(s.recoveryAcknowledged, boolean) || !optional(s.localRevision, nonnegative) ||
      !optional(s.localSavedAt, time) || !optional(s.imported, string) ||
      !optional(s.demoConfirmedDailyEntryKeys, v => Array.isArray(v) && v.every(string)) ||
      !optional(s.migration, validMigration) ||
      !optional(s.importJournal, v => record(v) && uuid(v.id) && string(v.hash) &&
        Array.isArray(v.items) && v.items.every(validEntity) && unique(v.items.map(e => e.key)) &&
        optional(v.phase, p => ["staging", "conflict", "verifying", "failed", "auth_required"].includes(p as string)) &&
        optional(v.error, string)) ||
      !optional(s.importReceipt, v => record(v) && uuid(v.batchId) && string(v.hash) && nonnegative(v.cursor) && time(v.verifiedAt)))
    throw Error("잘못된 백업 복구 정보입니다.");

  // Copy only known fields, excluding any old active import lease or old
  // successful sync proof. Cursor zero requires a fresh server pull.
  const incoming = s as unknown as State;
  if (!new WeeklyBook(incoming).complete) throw Error("잘못된 주간 기록입니다.");
  const restored: State = {
    entities: incoming.entities, outbox: incoming.outbox, conflicts: incoming.conflicts,
    cursor: 0, timezone: incoming.timezone,
    sync: { phase: "waiting", ...(incoming.sync?.finalPullPending === true ? { finalPullPending: true } : {}) },
  };
  const optionalFields = ["hydrated", "localRevision", "localSavedAt", "migration", "imported", "hasUserEdits",
    "demoConfirmedDailyEntryKeys", "recoveryAcknowledged", "importReceipt", "importJournal"] as const;
  for (const key of optionalFields) {
    if (incoming[key] !== undefined) Object.assign(restored, { [key]: incoming[key] });
  }
  // A user-selected restore is no longer an untouched demonstration cache.
  if (!expectedScope.startsWith("member:")) {
    // A guest carries its durable ownership and frozen import proof together.
    const proof = new Set(Object.values(incoming.entities).filter(e => e.kind === "days" && !e.deleted)
      .flatMap(e => (e.data[COLLECTION_OWNED] as string[] | undefined) ?? []));
    const owned = incoming.collectionOwnedIds ?? [];
    if (owned.length !== proof.size || owned.some(id => !proof.has(id))) throw Error("잘못된 컬렉션 소장 정보입니다.");
    if (owned.length) restored.collectionOwnedIds = owned;
    if(incoming.recapV1!==undefined)restored.recapV1=restoreGuestArchive(incoming.recapV1);
    restored.hasUserEdits = true;
  }
  // Member backup files are not authorization; fresh server pull restores rights.
  return restored;
}
