import { confirmationDeadline, editable } from "./record-window";
import {
  entityKey,
  isHabit,
  same,
  validDay,
  type Change,
  type Entity,
  type Habit,
  type Payload,
} from "./domain";
import { addCalendarDays as shift, recordDayKey } from "./record-day";
import { exceedsWeeklyGoal, validRule, weekStart, weeklyBonus, weeklyResult, type Phase, type Rule } from "./weekly-policy";
import type { State } from "./repository";

// Kept outside habits and habit_entries so an old client cannot seed these as daily tasks.
// Each day carries a set of immutable facts. Merging a retry is set union, not addition.
export const WEEKLY = "weeklyV1";
export type Settings = Omit<Habit, "completed" | "rating" | "memo"> & { widget?: boolean };
type Definition = {
  type: "define";
  settings: Settings;
  rule: Rule | null;
  next?: { from: string; rule: Rule | null };
  archived?: boolean;
};
type Practice = { type: "practice"; add: boolean; remove: string[]; explicitZero?: true; rating?: number; memo?: string };
type Evidence = { type: "confirm"; proof: string };
export type Fact = (Definition | Practice | Evidence) & {
  id: string;
  habit: string;
  day: string;
  at: string;
  zone: string;
  seq: number;
};
type EventOf<T extends Fact["type"]> = Extract<Fact, { type: T }>;
export type WeeklyCommand =
  | { type: "save"; settings: Settings; rule: Rule | null; fromDaily?: boolean; revision?: string }
  | { type: "archive"; habit: string }
  | { type: "add"; habit: string; day: string; id: string; firstProof?: string; restore?: { revision: string; rating: number } }
  | { type: "undo"; habit: string; day: string; target: string }
  | {
      type: "edit";
      habit: string;
      day: string;
      count: number;
      explicitZero?: true;
      rating: number;
      memo: string;
      revision: string;
    }
  | { type: "correctLimit"; week: string; habit: string; proof: string; confirmed: boolean; counts: number[] }
  | { type: "confirm"; week: string; selected: { habit: string; proof: string }[] };

function uuid(s: unknown): s is string {
  return typeof s === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(s);
}
function validSettings(settings: Settings) {
  return (
    !!settings &&
    isHabit({ ...settings, completed: false, rating: 0, memo: "" }) &&
    !!settings.title.trim() &&
    settings.title.length <= 80 &&
    !!settings.icon &&
    settings.icon.length <= 100 &&
    (settings.widget === undefined || typeof settings.widget === "boolean")
  );
}
export function validFacts(value: unknown, day: string): value is Record<string, Fact> {
  if (!value || Array.isArray(value) || typeof value !== "object" || !validDay(day)) return false;
  return Object.entries(value).every(([key, fact]: [string, Fact]) => {
    if (
      !fact ||
      !uuid(key) ||
      key !== fact.id ||
      fact.day !== day ||
      !uuid(fact.habit) ||
      !Number.isSafeInteger(fact.seq) ||
      fact.seq < 1 ||
      typeof fact.zone !== "string" ||
      !fact.zone ||
      typeof fact.at !== "string" ||
      !Number.isFinite(Date.parse(fact.at))
    )
      return false;
    let today: string;
    try {
      today = recordDayKey(new Date(fact.at), fact.zone);
    } catch {
      return false;
    }
    if (fact.type === "define")
      return (
        today === day &&
        validSettings(fact.settings) &&
        fact.habit === fact.settings.id &&
        (fact.rule === null || (!!fact.rule && validRule(fact.rule))) &&
        (fact.archived === undefined || typeof fact.archived === "boolean") &&
        (fact.next === undefined ||
          (!!fact.next &&
            fact.next.from === shift(weekStart(day), 7) &&
            (fact.next.rule === null || (!!fact.next.rule && validRule(fact.next.rule)))))
      );
    if (fact.type === "confirm")
      return day === shift(weekStart(today), -1) && typeof fact.proof === "string" && !!fact.proof;
    return (
      fact.type === "practice" &&
      day >= shift(weekStart(today), -7) &&
      day <= today &&
      typeof fact.add === "boolean" &&
      Array.isArray(fact.remove) &&
      fact.remove.every(uuid) &&
      (fact.explicitZero === undefined ||
        (fact.explicitZero === true && !fact.add && !fact.remove.length)) &&
      (fact.rating === undefined ||
        (Number.isInteger(fact.rating) && fact.rating >= 0 && fact.rating <= 5)) &&
      (fact.memo === undefined || (typeof fact.memo === "string" && fact.memo.length <= 500))
    );
  });
}

export function mergeFacts(a: unknown, b: unknown) {
  const result = { ...(a as Record<string, Fact>) };
  for (const [id, fact] of Object.entries((b ?? {}) as Record<string, Fact>)) {
    if (Object.hasOwn(result, id) && !same(result[id], fact)) throw Error("weekly_id_reused");
    result[id] = fact;
  }
  return result;
}

export class WeeklyBook {
  readonly definitions = new Map<string, EventOf<"define">[]>();
  private readonly records = new Map<string, EventOf<"practice">[]>();
  private readonly evidence = new Map<string, EventOf<"confirm">[]>();
  readonly days = new Set<string>();
  readonly confirmationDays = new Set<string>();
  readonly ids = new Map<string, Fact>();
  seq = 0;
  complete = true;
  constructor(state: Pick<State, "entities">) {
    const all: Fact[] = [];
    for (const row of Object.values(state.entities ?? {})) {
      if (row.kind !== "days" || row.deleted || !row.data[WEEKLY]) continue;
      const values = row.data[WEEKLY] as Record<string, Fact>;
      if (!validFacts(values, row.day)) {
        this.complete = false;
        continue;
      }
      for (const fact of Object.values(values)) {
        if (this.ids.has(fact.id)) {
          this.complete = false;
          continue;
        }
        all.push(fact);
        this.ids.set(fact.id, fact);
        this.seq = Math.max(this.seq, fact.seq);
      }
    }
    all.sort((a, b) => a.seq - b.seq || a.id.localeCompare(b.id));
    for (const f of all) {
      const key = f.habit + f.day;
      if (f.type === "define") {
        if (!this.definitions.has(f.habit)) this.definitions.set(f.habit, []);
        this.definitions.get(f.habit)!.push(f);
      } else if (f.type === "practice") {
        this.days.add(f.day);
        if (!this.records.has(key)) this.records.set(key, []);
        this.records.get(key)!.push(f);
      } else {
        this.confirmationDays.add(f.day);
        if (!this.evidence.has(key)) this.evidence.set(key, []);
        this.evidence.get(key)!.push(f);
      }
    }
  }
  definition(habit: string, day: string) {
    const def = this.definitions
      .get(habit)
      ?.filter((d) => d.day <= day)
      .at(-1);
    if (!def) return;
    if (def.next && day >= def.next.from) return { ...def, rule: def.next.rule, next: undefined };
    return def;
  }
  daily(habit: string, day: string) {
    const def = this.definition(habit, day);
    if (!def?.rule || (def.archived && def.day !== day)) return;
    const facts = this.records.get(habit + day) ?? [];
    const removed = new Set(facts.flatMap((f) => f.remove));
    const active = facts.filter((f) => f.add && !removed.has(f.id)).map((f) => f.id);
    const count = def.rule.once ? Number(active.length > 0) : active.length;
    // A zero is an observation only after an explicit choice. A memo or
    // undo alone cannot attest to a day, nor can a day confirm a whole week.
    const explicitZero = def.rule.mode === "limit" && !count &&
      facts.filter((f) => f.explicitZero || f.add || f.remove.length).at(-1)?.explicitZero === true;
    const changes = facts.filter((f) => f.add || f.remove.length).map((f) => f.id);
    const rating =
      def.rule.mode === "goal" && count
        ? (facts.filter((f) => f.rating !== undefined).at(-1)?.rating ?? 0)
        : 0;
    return {
      day,
      count,
      active,
      explicitZero,
      changes,
      rating,
      memo: facts.filter((f) => f.memo !== undefined).at(-1)?.memo ?? "",
      revision: [def.id, ...facts.map((f) => f.id)].join("."),
    };
  }
  week(habit: string, start: string, today: string) {
    const end = shift(start, 6);
    const def = this.definition(habit, end);
    if (!def?.rule || def.archived || start > today) return;
    const { rule, settings, next } = def;
    const days = Array.from({ length: 7 }, (_, i) => this.daily(habit, shift(start, i)));
    const count = days.reduce((sum, d) => sum + (d?.count ?? 0), 0);
    const partial = !days[0];
    const phase: Phase =
      today <= end ? "open" : partial ? "firstClosed" : today >= confirmationDeadline(start) ? "expired" : "closed";
    // Bind confirmation to the rule and every quantity mutation, not to the total or memo.
    const proof = [
      start,
      rule.mode,
      rule.n,
      Number(rule.once),
      ...days.map((d) => d?.changes.join(".") ?? "-"),
    ].join("|");
    const confirmed =
      this.complete && this.evidence.get(habit + end)?.some((e) => e.proof === proof) === true;
    return {
      habit,
      settings,
      start,
      end,
      days,
      count,
      partial,
      phase,
      proof,
      revision: def.id,
      rule,
      next,
      ...weeklyResult({ ...rule, count, phase, confirmed }),
    };
  }
  weeks(start: string, today: string) {
    return Array.from(this.definitions.keys()).flatMap((habit) => this.week(habit, start, today) ?? []);
  }
  validIds(start: string, today: string) {
    return this.weeks(start, today)
      .filter((w) => w.eligible)
      .map((w) => w.habit);
  }
  growth(day: string) {
    const goals = new Map<string, number>();
    if (this.days.has(day))
      for (const habit of this.definitions.keys()) {
        if (this.definition(habit, day)?.rule?.mode !== "goal") continue;
        const count = this.daily(habit, day)?.count;
        if (count) goals.set(habit, count);
      }
    const bonus = this.confirmationDays.has(day)
      ? weeklyBonus(this.validIds(weekStart(day), shift(day, 7)))
      : 0;
    return { goals, bonus };
  }
}
export type Week = NonNullable<ReturnType<WeeklyBook["week"]>>;

export function canConfirm(state: State, member: boolean) {
  return (
    !member ||
    (!!state.hydrated &&
      state.sync?.phase !== "syncing" &&
      !state.importJournal &&
      !state.sync?.finalPullPending &&
      !state.conflicts.some((c) => !c.resolved) &&
      (state.cursor > 0 || state.sync?.phase === "succeeded"))
  );
}

export function weeklyChanges(
  state: State,
  cmd: WeeklyCommand,
  today: string,
  zone: string,
  member: boolean,
): Change[] {
  const book = new WeeklyBook(state);
  if (!book.complete) throw Error("weekly_incomplete");
  const changes = new Map<string, Change>();
  const at = new Date().toISOString();
  function append(
    habit: string,
    day: string,
    item: Definition | Practice | Evidence,
    id = String(crypto.randomUUID()),
  ) {
    // IndexedDB keeps undefined keys but JSON/JSONB omits them. Canonicalize once
    // before storing so the signed-offline request and its server receipt agree.
    const fact: Fact = JSON.parse(
      JSON.stringify({ ...item, id, habit, day, zone, at, seq: ++book.seq }),
    );
    if (!validFacts({ [id]: fact }, day)) throw Error("invalid_weekly");
    const key = entityKey("days", day, day);
    const base = state.entities[key] ?? null;
    if (base?.deleted) throw Error("weekly_day_removed");
    const data: Payload = { ...(changes.get(key)?.data ?? base?.data ?? { timezone: zone }) };
    data[WEEKLY] = mergeFacts(data[WEEKLY], { [id]: fact });
    changes.set(key, { key, kind: "days", id: day, day, data, base, deleted: false });
  }
  if (cmd.type === "save") {
    const { settings, rule } = cmd;
    const old = book.definition(settings.id, today);
    const daily = state.entities[entityKey("habits", settings.id)];
    if (
      old?.archived ||
      old?.id !== cmd.revision ||
      (!!daily && !daily.deleted) !== !!cmd.fromDaily ||
      (!old && !cmd.fromDaily && !rule)
    )
      throw Error("weekly_stale");
    const current = old ? old.rule : cmd.fromDaily ? null : rule;
    const next = same(current, rule) ? undefined : { rule, from: shift(weekStart(today), 7) };
    if (
      old &&
      !book.definitions.get(settings.id)?.at(-1)?.next &&
      same(old.settings, settings) &&
      same(old.next, next)
    )
      return [];
    append(settings.id, today, { type: "define", settings, rule: current, ...(next && { next }) });
  } else if (cmd.type === "archive") {
    const def = book.definition(cmd.habit, today);
    if (!def || (!def.rule && !def.next) || def.archived) throw Error("weekly_stale");
    append(cmd.habit, today, { type: "define", settings: def.settings, rule: def.rule, archived: true });
  } else if (cmd.type === "correctLimit") {
    // One repository mutation for the whole move. Keep existing daily memo facts.
    if (!canConfirm(state, member) || cmd.week !== shift(weekStart(today), -7) || today >= confirmationDeadline(cmd.week))
      throw Error("weekly_read_only");
    const week = book.week(cmd.habit, cmd.week, today);
    if (!week || week.rule.mode !== "limit" || week.partial ||
        week.proof !== cmd.proof || !!week.eligible !== cmd.confirmed ||
        book.definition(cmd.habit, today)?.archived) throw Error("weekly_stale");
    if (cmd.counts.length !== 7) throw Error("invalid_weekly");
    for (const [i, row] of week.days.entries()) {
      const count = cmd.counts[i];
      if (!row || !Number.isSafeInteger(count) || count < 0 ||
          (week.rule.once && count > 1) || count - row.count > 1000)
        throw Error("invalid_weekly");
      if (count === row.count) continue;
      if (!editable(row.day,today)) throw Error("weekly_read_only");
      if (count < row.count)
        append(cmd.habit, row.day, { type: "practice", add: false, remove: row.active.slice(count) });
      if (count === 0)
        append(cmd.habit, row.day, { type: "practice", add: false, remove: [], explicitZero: true });
      for (let n = row.count; n < count; n++)
        append(cmd.habit, row.day, { type: "practice", add: true, remove: [] });
    }
  } else if (cmd.type === "confirm") {
    if (!canConfirm(state, member) || cmd.week !== shift(weekStart(today), -7) || today >= confirmationDeadline(cmd.week) || !cmd.selected.length)
      throw Error("weekly_incomplete");
    for (const { habit, proof } of cmd.selected) {
      const week = book.week(habit, cmd.week, today);
      if (!week || proof !== week.proof || book.definition(habit, today)?.archived)
        throw Error("weekly_stale");
      if (week.eligible) continue;
      if (week.status !== "pending") throw Error("weekly_ineligible");
      append(habit, week.end, { type: "confirm", proof });
    }
  } else {
    const { habit, day } = cmd;
    const rule = book.definition(habit, day)?.rule;
    const row = book.daily(habit, day);
    if (
      !rule ||
      !row ||
      !editable(day, today) ||
      book.definition(habit, today)?.archived
    )
      throw Error("weekly_read_only");
    // Re-read the entire week inside the repository transaction. A correction
    // on a different day does not change this row's revision.
    function checkIncrease(delta: number) {
      if (delta <= 0 || rule?.mode !== "goal") return;
      const week = book.week(habit, weekStart(day), today);
      if (!week) throw Error("weekly_read_only");
      if (exceedsWeeklyGoal(rule, week.count, delta)) throw Error("weekly_goal_reached");
    }
    if (cmd.type === "add") {
      const prior = book.ids.get(cmd.id);
      if (
        prior &&
        (prior.type !== "practice" || !prior.add || prior.habit !== habit || prior.day !== day)
      )
        throw Error("weekly_id_reused");
      // A second tap or a newer synced record must not turn the first check
      // into an additional count on a repeatable goal.
      if (!prior && cmd.firstProof !== undefined) {
        const start = weekStart(today);
        if (day !== today || rule.mode !== "goal" ||
            book.week(habit, start, today)?.proof !== cmd.firstProof ||
            book.weeks(start, today).some(w => w.rule.mode === "goal" && w.count))
          throw Error("weekly_stale");
      }
      if (!prior && cmd.restore && (cmd.restore.revision !== row.revision || row.count ||
        !rule.once || (rule.mode === "limit" && cmd.restore.rating))) throw Error("weekly_stale");
      if (!prior && (!rule.once || !row.count)) {
        checkIncrease(1);
        append(habit, day, {
          type: "practice", add: true, remove: [],
          ...(cmd.restore && { rating: cmd.restore.rating }),
        }, cmd.id);
      }
    } else if (cmd.type === "undo") {
      if (row.active.includes(cmd.target))
        append(habit, day, {
          type: "practice",
          add: false,
          remove: [cmd.target],
          ...(row.active.length === 1 && row.rating && { rating: 0 }),
        });
    } else {
      if (row.revision !== cmd.revision) throw Error("weekly_stale");
      if (
        !Number.isSafeInteger(cmd.count) ||
        cmd.count < 0 ||
        (rule.once && cmd.count > 1) ||
        cmd.count - row.count > 1000 ||
        (rule.mode === "limit" && cmd.rating)
      )
        throw Error("invalid_weekly");
      if (cmd.explicitZero && (rule.mode !== "limit" || cmd.count !== 0))
        throw Error("invalid_weekly");
      checkIncrease(cmd.count - row.count);
      const rating = cmd.count ? cmd.rating : 0;
      const remove = cmd.count < row.count ? row.active.slice(cmd.count) : [];
      for (let i = row.count; i < cmd.count; i++)
        append(habit, day, { type: "practice", add: true, remove: [] });
      if (remove.length || rating !== row.rating || row.memo !== cmd.memo)
        append(habit, day, {
          type: "practice",
          add: false,
          remove,
          ...(rating !== row.rating && { rating }),
          ...(row.memo !== cmd.memo && { memo: cmd.memo }),
        });
      // Append after any removals. This fact alone does not affect the quantity proof.
      // A saved reduction is an observation even if the old confirmation just expired.
      const reducedToZero = rule.mode === "limit" && row.count > 0 && cmd.count === 0;
      if ((cmd.explicitZero || reducedToZero) && !row.explicitZero)
        append(habit, day, { type: "practice", add: false, remove: [], explicitZero: true });
    }
  }
  return [...changes.values()];
}
