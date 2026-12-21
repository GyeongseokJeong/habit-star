import {sealGuest,type Archive} from "./sealed-recap";
import { dailyCorrection } from "./record-window";
import type { DailyRecordPatch } from "./domain";
import { WeeklyBook, WEEKLY, weeklyChanges, type WeeklyCommand } from "./weekly";
import { recordDayKey } from "./record-day.js";
import type { SyncMetadata } from "./sync-status";
import { validateWidgetPractice, type WidgetPracticeCommand, type WidgetPracticeResult } from "./widget-practice";
import { openDB, type IDBPDatabase } from "idb";
import {
  type Change,
  type Entity,
  type Habit,
  type History,
  type Operation,
  type Conflict,
  entityKey,
  definition,
  entry,
  view,
  same,
} from "./domain";
import { captureLegacy, migrateLegacy, type Migration } from "./migration";
import { parseRestorableState } from "./restore-backup";
import { COLLECTION_OWNER, COLLECTION_SELECTION, COLLECTION_PEAK, COLLECTION_OWNED, committedCollectionMilestone, storedCollectionPeak, dayGrowth, lockedCollectionId, selectedCollectionId } from "../constellation/collection-growth";
import { isOwnedCollectionId, RELEASED_EARNED_COLLECTION_IDS } from "../constellation/collections";
import { claimReleasedCollection, mergeOwnedCollectionIds } from "../constellation/collection-choice-policy";
import { isFreshGuestDemo } from "../constellation/growth";
// Capture the guest's last earned boundary before any later corrections. The
// server can replay the immutable weekly prefix and the daily inputs without
// copying titles, notes or ratings. Each two-bit value is scheduled + completed.
function guestPeakInputs(s: State) {
  const daily: Record<string, number> = {};
  for (const row of Object.values(s.entities)) {
    if (row.kind !== "habit_entries" || row.deleted) continue;
    const repeat = row.data.repeatDays as number[] | undefined;
    const scheduled = !repeat || repeat.includes(new Date(row.day + "T12:00Z").getUTCDay());
    daily[row.key] = Number(scheduled) * 2 + Number(row.data.completed === true);
  }
  return { guestPeakInputs: { seq: new WeeklyBook(s).seq, daily } };
}

export type State = {
  recapV1?: Archive;
  entities: Record<string, Entity>;
  outbox: Operation[];
  conflicts: Conflict[];
  cursor: number;
  hydrated?: boolean;
  localRevision?: number;
  localSavedAt?: string;
  sync?: SyncMetadata;
  timezone: string;
  migration?: Migration;
  importLock?: { owner: string; until: number };
  imported?: string;
  hasUserEdits?: boolean;
  /** Permanent earned IDs; members only extend this cache from authenticated RPCs. */
  collectionOwnedIds?: string[];
  /** Set only when a genuinely new guest repository is initialized. */
  constellationFirstChoicePending?: boolean;
  /** Explicitly confirmed completions of freshly seeded guest demonstration records. */
  demoConfirmedDailyEntryKeys?: string[];
  recoveryAcknowledged?: boolean;
  importReceipt?: {
    batchId: string;
    hash: string;
    cursor: number;
    verifiedAt: string;
  };
  importJournal?: {
    id: string;
    hash: string;
    items: Entity[];
    phase?: "staging" | "conflict" | "verifying" | "failed" | "auth_required";
    error?: string;
  };
};
export type Snapshot = {
  weeklyReminders?: import("./weekly-reminders").WeeklyAlarm[];
  habits: Habit[];
  history: History;
  day: string;
  state: State;
};
export interface HabitRepository {
  load(): Promise<Snapshot>;
  ensureDay(): Promise<void>;
  update(id: string, patch: Partial<Habit>): Promise<void>;
  create(habit: Habit): Promise<void>;
  remove(id: string): Promise<void>;
  exportBackup(): Promise<string>;
}
const empty = (timezone: string): State => ({
  entities: {},
  outbox: [],
  conflicts: [],
  cursor: 0,
  timezone,
});
export class LocalRepository implements HabitRepository {
  private dbPromise: Promise<IDBPDatabase>;
  private channel: BroadcastChannel | null;
  private listeners = new Set<() => void>();
  constructor(
    readonly scope: string,
    private samples: () => Habit[] = () => [],
    private storage?: Pick<Storage, "getItem">,
    readonly timezone = Intl.DateTimeFormat().resolvedOptions().timeZone,
    private readonly existingOnly = false,
  ) {
    this.dbPromise = openDB("byeolharu-v2", 1, {
      upgrade(db, _old, _new, tx) {
        if (existingOnly) {
          // idb exposes a separate transaction completion promise. An
          // intentional abort rejects both it and the open request.
          void tx.done.catch(() => {});
          tx.abort();
          return;
        }
        db.createObjectStore("scopes");
        db.createObjectStore("backups");
      },
    });
    this.channel =
      typeof BroadcastChannel !== "undefined"
        ? new BroadcastChannel("byeolharu-v2")
        : null;
  }
  get member() {
    return this.scope.startsWith("member:");
  }
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    const listener = (e: MessageEvent) => {
      if (e.data === this.scope) fn();
    };
    this.channel?.addEventListener("message", listener);
    return () => {
      this.listeners.delete(fn);
      this.channel?.removeEventListener("message", listener);
    };
  }
  close() {
    this.listeners.clear();
    this.channel?.close();
    void this.dbPromise.then((db) => db.close()).catch(() => {});
  }
  private notify() {
    for (const fn of this.listeners) fn();
    this.channel?.postMessage(this.scope);
  }
  async initialize() {
    const db = await this.dbPromise;
    if (await db.get("scopes", this.scope)) return;
    if (this.existingOnly) throw Error("storage_unavailable");
    const state = empty(this.timezone);
    if (!this.member) {
      const backup = captureLegacy(this.storage ?? localStorage);
      // Persist raw bytes before parsing. This backup survives conversion failure.
      await db.put("backups", backup, backup.sourceId);
      state.migration = migrateLegacy(
        backup,
        recordDayKey(new Date()),
        this.samples(),
      );
      if (isFreshGuestDemo(state)) state.constellationFirstChoicePending = true;
      state.entities = Object.fromEntries(
        state.migration.entities.map((e) => [e.key, e]),
      );
    }
    const tx = db.transaction("scopes", "readwrite");
    if (!(await tx.store.get(this.scope)))
      await tx.store.put(state, this.scope);
    await tx.done;
    if (!this.member) await this.ensureDay();
  }
  async mutate(fn: (state: State) => void) {
    const db = await this.dbPromise,
      tx = db.transaction("scopes", "readwrite");
    try {
      const state = (await tx.store.get(this.scope)) as State | undefined;
      if (!state) throw Error("storage_unavailable");
      if(!this.member)sealGuest(state,recordDayKey(new Date()));
      fn(state);
      await tx.store.put(state, this.scope);
      await tx.done;
    } catch (e) {
      try {
        tx.abort();
      } catch {}
      await tx.done.catch(() => {});
      throw e;
    }
    this.notify();
  }
  async state() {
    const s = (await (await this.dbPromise).get("scopes", this.scope)) as
      State | undefined;
    if (!s) throw Error("storage_unavailable");
    return s;
  }
  async load(): Promise<Snapshot> {
    const state = await this.state(),
      day = recordDayKey(new Date(), this.member ? state.timezone : undefined),
      entities = Object.values(state.entities),
      history: History = {};
    for (const e of entities)
      if (e.kind === "days" && !e.deleted)
        history[e.day] = view(entities, e.day);
    return { day, habits: view(entities, day), history, state };
  }
  /** Today's projection only; cold runtime does not calculate every historical day. */
  async loadToday(): Promise<Snapshot> {
    const state = await this.state(), day = recordDayKey(new Date(), this.member ? state.timezone : undefined);
    const habits = view(Object.values(state.entities), day);
    const row = state.entities[entityKey("days", day, day)];
    return { day, habits, history: row && !row.deleted ? { [day]: habits } : {}, state };
  }
  private apply(s: State, changes: Change[], conflictId?: string) {
    if (!changes.length) return;
    if (!this.member && s.importLock && s.importLock.until > Date.now())
      throw Error("기록 이전 중에는 비회원 기록을 잠시 편집할 수 없어요.");
    if (changes.some((c) => !c.seed && c.kind !== "days")) s.hasUserEdits = true;
    const affectedDays = [...new Set(changes.filter(c => !c.seed && (c.kind === "habit_entries" || (c.kind === "days" && c.data[WEEKLY] !== c.base?.data[WEEKLY] && !!c.data[WEEKLY]))).map(c => c.day))];
    const priorMilestone = affectedDays.length && !conflictId ? committedCollectionMilestone(s) : 0;
    const priorProof = !this.member && priorMilestone > 0 && priorMilestone > storedCollectionPeak(s) ? guestPeakInputs(s) : undefined;
    const beforeOwners = new Map(affectedDays.filter(day => !lockedCollectionId(s, day))
      .map(day => [day, { id: selectedCollectionId(s, day), points: dayGrowth(s, day) }]));
    // The fresh guest introduction includes three pre-completed example habits.
    // Explicit changes to daily completion/rating must count as real actions,
    // even if the user later returns the entry to its seeded visual values.
    // Configuration-only changes do not confirm example practice.
    const initial = s.migration?.backup.raw;
    const freshGuestSamples =
      !this.member &&
      initial &&
      ["byeolharu_v1_habits", "byeolharu_v1_history", "byeolharu_v1_day"].every(
        (key) => initial[key] == null,
      );
    if (freshGuestSamples) {
      const confirmed = new Set(s.demoConfirmedDailyEntryKeys ?? []);
      for (const change of changes) {
        if (
          !change.seed &&
          change.kind === "habit_entries" &&
          change.base &&
          (change.base.data.completed !== change.data.completed ||
            change.base.data.rating !== change.data.rating)
        ) {
          confirmed.add(change.key);
        }
      }
      if (confirmed.size) s.demoConfirmedDailyEntryKeys = [...confirmed];
    }
    s.localRevision = (s.localRevision ?? 0) + 1;
    s.localSavedAt = new Date().toISOString();
    if (s.sync?.phase === "succeeded") s.sync = { ...s.sync, phase: "waiting" };
    for (const c of changes)
      s.entities[c.key] = {
        key: c.key,
        kind: c.kind,
        id: c.id,
        day: c.day,
        data: c.data,
        deleted: c.deleted,
        version: c.base?.version ?? 0,
      };
    // Freeze the first real practice's owner as part of the *same* durable
    // record operation, including warm/cold widget writes and reversals.
    // Existing legacy real practice also locks before its first edit.
    if (!conflictId) for (const [day, before] of beforeOwners) {
      if (before.points === 0 && dayGrowth(s, day) === 0) continue;
      const key = entityKey("days", day, day);
      const base = s.entities[key];
      if (!base || base.deleted || lockedCollectionId(s, day)) continue;
      const data = { ...base.data, [COLLECTION_OWNER]: before.id };
      const index = changes.findIndex(c => c.key === key);
      if (index >= 0) changes[index] = { ...changes[index], data };
      else changes.push({ key, kind: "days", id: day, day, base: structuredClone(base), data, deleted: false });
      s.entities[key] = { ...base, data };
    }
    if (affectedDays.length && !conflictId) {
      const milestone = Math.max(priorMilestone, committedCollectionMilestone(s));
      if (milestone > storedCollectionPeak(s)) {
        const day = recordDayKey(new Date(), this.member ? s.timezone : undefined);
        const key = entityKey("days", day, day);
        const base = s.entities[key];
        if (base && !base.deleted) {
          const data = { ...base.data, [COLLECTION_PEAK]: milestone,
            ...(!this.member && (milestone === priorMilestone && priorProof ? priorProof : guestPeakInputs(s))) };
          const index = changes.findIndex(c => c.key === key);
          if (index >= 0) changes[index] = { ...changes[index], data };
          else changes.push({ key, kind: "days", id: day, day, base: structuredClone(base), data, deleted: false });
          s.entities[key] = { ...base, data };
        }
      }
    }
    if (this.member)
      s.outbox.push({
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        changes,
        conflictId,
      });
  }
  async ensureDay(stillAllowed = () => true, requireHydration = this.member && this.existingOnly) {
    await this.mutate((s) => {
      if (!stillAllowed()) throw Error("account_changed");
      if (requireHydration && !s.hydrated) return;
      const day = recordDayKey(new Date(), this.member ? s.timezone : undefined),
        key = entityKey("days", day, day);
      // Apply a pending mode change at first access on/after the boundary,
      // including a day already seeded by a second or older device.
      const alreadySeeded = !!s.entities[key];
      const book = new WeeklyBook(s);
      for (const [habit, defs] of book.definitions) {
        const last = defs.at(-1)!;
        if (!last.next || last.next.from > day || last.archived) continue;
        const defKey = entityKey("habits", habit);
        const base = s.entities[defKey];
        const daily = !last.next.rule;
        const transitions: Change[] = [];
        if (daily !== Boolean(base && !base.deleted)) {
          const h: Habit = { ...last.settings, completed: false, rating: 0, memo: "" };
          const pos = Number(base?.data.position ?? book.definitions.size);
          for (const kind of ["habits", "habit_entries"] as const) {
            const date = kind === "habits" ? "" : day;
            const key = entityKey(kind, habit, date);
            const row = s.entities[key];
            if (!daily && (!row || row.deleted)) continue;
            if (daily && kind === "habit_entries" && row && !row.deleted) continue;
            transitions.push({ key, kind, day: date, id: habit, base: row ?? null, deleted: !daily,
              data: daily ? kind === "habits" ? definition(h, pos) : entry(h, pos) : row.data });
          }
        }
        // Consume the reservation in the same transaction. Daily deletion cannot resurrect it.
        const projected = { ...s, entities: { ...s.entities } };
        for (const c of transitions) projected.entities[c.key] = { ...c, version: c.base?.version ?? 0 };
        const zone = this.member ? s.timezone : Intl.DateTimeFormat().resolvedOptions().timeZone;
        const applied = weeklyChanges(projected, { type: "save", revision: last.id, settings: last.settings,
          rule: last.next.rule, fromDaily: daily }, day, zone, this.member);
        this.apply(s, [...transitions, ...applied]);
      }
      if (alreadySeeded) return;
      const changes: Change[] = s.entities[key] ? [] : [
        {
          key,
          kind: "days",
          id: day,
          day,
          base: null,
          data: { timezone: s.timezone },
          deleted: false,
          seed: true,
        },
      ];
      for (const e of Object.values(s.entities).filter(
        (e) => e.kind === "habits" && !e.deleted,
      )) {
        const entryKey = entityKey("habit_entries", e.id, day);
        // Missing day metadata must never overwrite an existing entry.
        if (s.entities[entryKey]) continue;
        changes.push({
          key: entryKey,
          kind: "habit_entries",
          id: e.id,
          day,
          base: null,
          data: { ...e.data, completed: false, rating: 0, memo: "" },
          deleted: false,
          seed: true,
        });
      }
      this.apply(s, changes);
    });
  }
  async correctDaily(expected: Entity, patch: DailyRecordPatch, expectedDay: string, allowed = () => true) {
    await this.mutate(s => {
      if (!allowed()) throw Error("account_changed");
      if (this.member && !s.hydrated) throw Error("storage_unavailable");
      const today = recordDayKey(new Date(), this.member ? s.timezone : undefined);
      if (today !== expectedDay) throw Error("day_changed");
      this.apply(s, dailyCorrection(s, today, expected, patch));
    });
  }
  async weekly(cmd: WeeklyCommand, expectedDay: string, allowed = () => true) {
    await this.mutate(s => {
      if (!allowed()) throw Error("account_changed");
      const zone = this.member ? s.timezone : Intl.DateTimeFormat().resolvedOptions().timeZone;
      const today = recordDayKey(new Date(), zone);
      if (today !== expectedDay) throw Error("day_changed");
      const changes = weeklyChanges(s, cmd, today, zone, this.member);
      // A daily definition remains active until its reservation takes effect.
      // Its presentation and the reservation must succeed (or abort) together.
      if ((cmd.type==="save" && cmd.fromDaily) || cmd.type==="archive") {
        const id = cmd.type==="save" ? cmd.settings.id : cmd.habit;
        for (const kind of ["habits","habit_entries"] as const) {
          const day = kind==="habits" ? "" : today;
          const key = entityKey(kind,id,day);
          const base = s.entities[key];
          if (!base || base.deleted) continue;
          if (s.conflicts.some(c=>!c.resolved && c.operation.changes.some(change=>change.key===key))) throw Error("conflict");
          const data = cmd.type==="archive" ? base.data : {
            ...base.data,title:cmd.settings.title,icon:cmd.settings.icon,timeGroup:cmd.settings.timeGroup,
            ...((base.data.anytime || cmd.settings.anytime) && { anytime: !!cmd.settings.anytime }),
            scheduledTime:cmd.settings.scheduledTime??null,alarmEnabled:cmd.settings.alarmEnabled,
            ...(!cmd.rule && cmd.settings.repeatDays && {repeatDays:cmd.settings.repeatDays}),
          };
          if (cmd.type==="archive" || !same(data,base.data)) changes.push({key,kind,id,day,base,data,deleted:cmd.type==="archive"});
        }
      }
      if (changes.length) s.hasUserEdits = true;
      this.apply(s, changes);
    });
  }
  async chooseCollection(id: string, stillAllowed = () => true, expectedDay?: string) {
    await this.mutate(s => {
      if (!isOwnedCollectionId(id, s.collectionOwnedIds)) throw Error("invalid_collection");
      if (!stillAllowed()) throw Error("account_changed");
      if (this.member && !s.hydrated) throw Error("storage_unavailable");
      const day = recordDayKey(new Date(), this.member ? s.timezone : undefined);
      if (expectedDay !== undefined && day !== expectedDay) throw Error("day_changed");
      const key = entityKey("days", day, day);
      const base = s.entities[key];
      if (!base || base.deleted) throw Error("storage_unavailable");
      const previous = selectedCollectionId(s, day);
      const locked = lockedCollectionId(s, day) ?? (dayGrowth(s, day) > 0 ? previous : undefined);
      const data = { ...base.data, [COLLECTION_SELECTION]: id, ...(locked ? { [COLLECTION_OWNER]: locked } : {}) };
      if (!same(base.data, data)) this.apply(s, [{ key, kind: "days", id: day, day, base: structuredClone(base), data, deleted: false }]);
      s.constellationFirstChoicePending = false;
    });
  }
  /** Guest acquisition is atomic with the permanent milestone and frozen
   * import proof. Never queue an optimistic member claim. */
  async claimGuestCollection(id: string, stillAllowed = () => true, expectedDay?: string,
    releasedIds: readonly string[] = RELEASED_EARNED_COLLECTION_IDS) {
    if (this.member) throw Error("member_collection_requires_server");
    let status: ReturnType<typeof claimReleasedCollection>["status"] = "no-choice";
    await this.mutate(s => {
      if (!stillAllowed()) throw Error("account_changed");
      if (s.importLock && s.importLock.until > Date.now()) throw Error("import_in_progress");
      const day = recordDayKey(new Date());
      if (expectedDay !== undefined && day !== expectedDay) throw Error("day_changed");
      const key = entityKey("days", day, day);
      const base = s.entities[key];
      if (!base || base.deleted) throw Error("storage_unavailable");
      const peak = Math.max(storedCollectionPeak(s), committedCollectionMilestone(s));
      const result = claimReleasedCollection({ highestCommittedPoints: peak, ownedEarnedIds: s.collectionOwnedIds ?? [] }, id, releasedIds);
      status = result.status;
      if (result.status !== "claimed") return;
      s.collectionOwnedIds = [...result.state.ownedEarnedIds];
      this.apply(s, [{ key, kind: "days", id: day, day, base: structuredClone(base),
        data: { ...base.data, [COLLECTION_PEAK]: peak, [COLLECTION_OWNED]: s.collectionOwnedIds,
          ...(peak > storedCollectionPeak(s) && guestPeakInputs(s)) }, deleted: false }]);
      s.hasUserEdits = true;
    });
    return status;
  }
  async acceptMemberCollectionOwnership(ids: unknown, stillAllowed = () => true) {
    if (!this.member) throw Error("invalid_scope");
    await this.mutate(s => {
      if (!stillAllowed() || !s.hydrated) throw Error("account_changed");
      s.collectionOwnedIds = mergeOwnedCollectionIds(s.collectionOwnedIds, ids);
    });
  }
  async observeCollectionMilestone(stillAllowed = () => true, expectedDay?: string) {
    await this.mutate(s => {
      if (!stillAllowed() || (this.member && !s.hydrated)) throw Error("account_changed");
      const day = recordDayKey(new Date(), this.member ? s.timezone : undefined);
      if (expectedDay !== undefined && day !== expectedDay) throw Error("day_changed");
      const peak = committedCollectionMilestone(s);
      if (peak <= storedCollectionPeak(s)) return;
      const key = entityKey("days", day, day);
      const base = s.entities[key];
      if (!base || base.deleted) throw Error("storage_unavailable");
      this.apply(s, [{ key, kind: "days", id: day, day, base: structuredClone(base),
        data: { ...base.data, [COLLECTION_PEAK]: peak, ...(!this.member && guestPeakInputs(s)) }, deleted: false }]);
    });
  }
  async create(h: Habit) {
    await this.mutate((s) => {
      const day = recordDayKey(new Date(), this.member ? s.timezone : undefined),
        position =
          Math.max(
            -1,
            ...Object.values(s.entities)
              .filter((e) => e.kind === "habits")
              .map((e) => Number(e.data.position)),
          ) + 1;
      this.apply(s, [
        {
          key: entityKey("habits", h.id),
          kind: "habits",
          id: h.id,
          day: "",
          base: null,
          data: definition(h, position),
          deleted: false,
        },
        {
          key: entityKey("habit_entries", h.id, day),
          kind: "habit_entries",
          id: h.id,
          day,
          base: null,
          data: entry(
            { ...h, completed: false, rating: 0, memo: "" },
            position,
          ),
          deleted: false,
        },
      ]);
    });
  }
  async update(id: string, patch: Partial<Habit>) {
    await this.edit(id, patch, false);
  }
  async remove(id: string) {
    await this.edit(id, {}, true);
  }
  private async edit(id: string, patch: Partial<Habit>, deleted: boolean) {
    await this.mutate((s) => {
      const day = recordDayKey(new Date(), this.member ? s.timezone : undefined),
        changes: Change[] = [];
      const definitionFields = [
        "title",
        "icon",
        "timeGroup",
        "anytime",
        "scheduledTime",
        "repeatDays",
        "alarmEnabled",
      ];
      for (const kind of ["habits", "habit_entries"] as const) {
        const key = entityKey(kind, id, kind === "habits" ? "" : day),
          base = s.entities[key];
        if (!base || base.deleted) continue;
        const data = { ...base.data };
        for (const [k, v] of Object.entries(patch))
          if (
            k !== "id" &&
            (kind === "habit_entries" || definitionFields.includes(k))
          )
            data[k] = v ?? null;
        if ("scheduledTime" in patch)
          data.scheduledTime = patch.scheduledTime ?? null;
        if (deleted || !same(data, base.data))
          changes.push({
            key,
            kind,
            id,
            day: base.day,
            base: structuredClone(base),
            data,
            deleted,
          });
      }
      this.apply(s, changes);
    });
  }
  /**
   * The caller must be the currently verified repository owner. No native
   * intent may choose a repository. Validation and daily-entry write share
   * the same transaction; member changes use the standard durable Outbox.
   */
  async applyWidgetPractice(command: WidgetPracticeCommand, stillAllowed: () => boolean = () => true): Promise<WidgetPracticeResult> {
    // Reject by aborting the transaction: no state write or notify on failure.
    class Rejected extends Error {
      constructor(readonly result: WidgetPracticeResult) { super(result); }
    }
    try {
      await this.mutate((s) => {
        const day = recordDayKey(new Date(), this.member ? s.timezone : undefined);
        if (!stillAllowed()) throw new Rejected("not-ready");
        const checked = validateWidgetPractice(command, this.scope, day, s, this.member);
        if (checked.kind === "weekly") {
          const zone = this.member ? s.timezone : Intl.DateTimeFormat().resolvedOptions().timeZone;
          const changes = weeklyChanges(s, checked.action, day, zone, this.member);
          if (!changes.length) throw new Rejected("stale");
          s.hasUserEdits = true;
          this.apply(s, changes);
          return;
        }
        if (checked.kind !== "ready") throw new Rejected(checked.kind);
        const base = checked.base;
        this.apply(s, [{
          key: base.key, kind: "habit_entries", id: base.id, day,
          base: structuredClone(base),
          // The validated target rating and completion are one daily entry
          // change; preserve the definition, past entries and memo.
          data: { ...base.data, completed: command.completed, rating: checked.rating },
          deleted: false,
        }]);
      });
      return "saved";
    } catch (error) {
      if (error instanceof Rejected) return error.result;
      throw error;
    }
  }
  async changeHabits(update: (habits: Habit[]) => Habit[], stillAllowed = () => true, expectedDay?: string) {
    await this.mutate((s) => {
      if (!stillAllowed()) throw Error("account_changed");
      const day = recordDayKey(new Date(), this.member ? s.timezone : undefined);
      if (expectedDay !== undefined && day !== expectedDay) throw Error("day_changed");
      const before = view(Object.values(s.entities), day),
        after = update(structuredClone(before));
      const changes: Change[] = [];
      let nextPosition =
        Math.max(
          -1,
          ...Object.values(s.entities)
            .filter((e) => e.kind === "habits")
            .map((e) => Number(e.data.position)),
        ) + 1;
      for (const [i, h] of after.entries()) {
        const prior = before.find((x) => x.id === h.id);
        if (
          (!prior || !same(prior, h)) &&
          s.conflicts.some(
            (c) =>
              !c.resolved && c.operation.changes.some((x) => x.id === h.id),
          )
        )
          throw Error("conflict");
        const old = before.find((x) => x.id === h.id);
        const insertionPosition = old ? i : nextPosition++;
        for (const kind of ["habits", "habit_entries"] as const) {
          if (
            kind === "habits" &&
            old &&
            same(definition(old, 0), definition(h, 0))
          )
            continue;
          const key = entityKey(kind, h.id, kind === "habits" ? "" : day),
            base = s.entities[key] ?? null;
          const position = base?.data.position ?? insertionPosition;
          const data =
            kind === "habits"
              ? definition(h, Number(position))
              : entry(h, Number(position));
          if (!old || !base || !same(base.data, data))
            changes.push({
              key,
              kind,
              id: h.id,
              day: kind === "habits" ? "" : day,
              base: base ? structuredClone(base) : null,
              data,
              deleted: false,
            });
        }
      }
      for (const old of before)
        if (!after.some((h) => h.id === old.id)) {
          if (
            s.conflicts.some(
              (c) =>
                !c.resolved && c.operation.changes.some((x) => x.id === old.id),
            )
          )
            throw Error("conflict");
        }
      for (const old of before)
        if (!after.some((h) => h.id === old.id))
          for (const kind of ["habits", "habit_entries"] as const) {
            const key = entityKey(kind, old.id, kind === "habits" ? "" : day),
              base = s.entities[key];
            if (base)
              changes.push({
                key,
                kind,
                id: old.id,
                day: base.day,
                base: structuredClone(base),
                data: base.data,
                deleted: true,
              });
          }
      this.apply(s, changes);
    });
  }
  async exportBackup() {
    const db = await this.dbPromise;
    const tx = db.transaction(["scopes", "backups"], "readonly");
    const state = (await tx.objectStore("scopes").get(this.scope)) as State | undefined;
    if (!state) throw Error("storage_unavailable");
    // Legacy originals belong to the guest recovery path, not to a member
    // backup (even if the guest and member share a device).
    const legacy = this.member ? [] : await tx.objectStore("backups").getAll();
    await tx.done;
    return JSON.stringify({
      // Older apps reject v3 rather than importing only daily records.
      format: Object.values(state.entities).some(e => e.kind === "days" && e.data[WEEKLY])
        ? "byeolharu-backup-v3" : "byeolharu-backup-v2",
      scope: this.scope,
      exportedAt: new Date().toISOString(), state, legacy,
    }, null, 2);
  }
  async acknowledgeRecovery() {
    await this.mutate((s) => {
      s.recoveryAcknowledged = true;
    });
  }
  async restoreBackup(content: string, active: () => boolean = () => true) {
    const incoming = parseRestorableState(content, this.scope);
    const write = () => this.mutate(s => {
      // The scope can change while queued behind an IDB transaction or a
      // sync/import lock. Do not write to a stale, logged-out account.
      if (!active()) throw Error("계정이 변경되어 복원을 중단했습니다.");
      const meaningful = Object.values(s.entities).some(e => e.kind !== "days" || e.data[WEEKLY]);
      const freshGuest = !this.member && s.migration &&
        ["byeolharu_v1_habits", "byeolharu_v1_history", "byeolharu_v1_day"]
          .every(k => s.migration!.backup.raw[k] === null) &&
        !s.hasUserEdits && !s.demoConfirmedDailyEntryKeys?.length;
      const pending = s.outbox.length || s.conflicts.some(c => !c.resolved) ||
        s.importJournal || s.sync?.finalPullPending ||
        (s.importLock && s.importLock.until > Date.now());
      if (pending || (meaningful && !freshGuest) || s.hasUserEdits ||
          s.demoConfirmedDailyEntryKeys?.length)
        throw Error("기록이 없는 같은 계정·새 브라우저에서 복원해주세요. 기존 기록은 덮어쓰지 않았습니다.");
      // If Web Locks are unavailable, a persisted running attempt is not
      // safe to replace. A subsequent successful sync can settle it.
      if (this.member && (typeof navigator === "undefined" || !navigator.locks) && s.sync?.phase === "syncing")
        throw Error("동기화 상태를 확인한 뒤 다시 시도해주세요.");
      // Replace rather than merge; optional metadata from the empty target
      // must not masquerade as imported data or a recovery receipt.
      for (const key of Object.keys(s)) Reflect.deleteProperty(s, key);
      Object.assign(s, structuredClone(incoming));
    });
    if (this.member && typeof navigator !== "undefined" && navigator.locks) {
      await navigator.locks.request("sync:" + this.scope, { ifAvailable: true }, async lock => {
        if (!lock) throw Error("동기화 또는 기록 이전이 진행 중이에요. 완료 후 다시 시도해주세요.");
        await write();
      });
    } else await write();
  }
  /** Only a logout may use this conditional purge. Account withdrawal uses
   * the unconditional, explicitly authorized purge of its confirmed scope.
   */
  static async purgeScopeIfUnchanged(scope: string, approved: State, canPurge: () => boolean = () => true) {
    const db = await openDB("byeolharu-v2", 1);
    try {
      const tx = db.transaction("scopes", "readwrite");
      const current = await tx.store.get(scope) as State | undefined;
      const unchanged = canPurge() && (!current || same(current, approved));
      if (unchanged && current) await tx.store.delete(scope);
      await tx.done;
      return unchanged;
    } finally { db.close(); }
  }
  static async purgeScope(scope: string) {
    const db = await openDB("byeolharu-v2", 1);
    try {
      await db.delete("scopes", scope);
    } finally {
      db.close();
    }
  }
  async clear() {
    const db = await this.dbPromise;
    await db.delete("scopes", this.scope);
    this.notify();
  }
  async resolve(conflict: Conflict, useLocal: boolean) {
    await this.mutate((s) => {
      const found = s.conflicts.find((c) => c.id === conflict.id);
      if (
        !found ||
        found.resolved ||
        s.outbox.some((op) => op.conflictId === conflict.id)
      )
        return;
      const changes = conflict.operation.changes.map((c) => {
        const base = conflict.remote.find((r) => r.key === c.key) ?? null;
        return {
          ...c,
          seed: false,
          base,
          data: useLocal ? c.data : (base?.data ?? c.data),
          deleted: useLocal ? c.deleted : (base?.deleted ?? true),
        };
      });
      this.apply(s, changes, conflict.id);
      // Keep the conflict visible until the resolution operation is acknowledged.
    });
  }
}

/** The guest adapter never creates Auth identities or queues network writes. */
export class GuestRepository extends LocalRepository {
  constructor(
    samples: () => Habit[] = () => [],
    storage?: Pick<Storage, "getItem">,
  ) {
    super("guest", samples, storage);
  }
}
/** Member cache/Outbox identity is fixed for the lifetime of the adapter. */
export class MemberRepository extends LocalRepository {
  override async ensureDay(stillAllowed = () => true) {
    await super.ensureDay(stillAllowed, true);
  }
  override async changeHabits(update: (habits: Habit[]) => Habit[], stillAllowed = () => true, expectedDay?: string) {
    if (!(await this.state()).hydrated)
      throw Error("처음 로그인할 때는 한 번의 동기화가 필요해요.");
    await super.changeHabits(update, stillAllowed, expectedDay);
  }
  constructor(userId: string, existingOnly = false) {
    if (!/^[0-9a-f-]{36}$/.test(userId)) throw Error("invalid_user_id");
    super(`member:${userId}`, undefined, undefined, undefined, existingOnly);
  }
}
