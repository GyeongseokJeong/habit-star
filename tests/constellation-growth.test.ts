import { describe, expect, it } from "vitest";
import { calculateConstellationGrowth, earnedStageFromCompletion, isFreshGuestDemo } from "../lib/constellation/growth";
import { getConstellationStage } from "../lib/constellation/art";
import { entityKey, type Habit, type Entity } from "../lib/habits/domain";
import type { Snapshot, State } from "../lib/habits/repository";

const today = "2026-11-17";
const habit = (id: string, completed = true, rating = 0): Habit => ({
  id, title: id, icon: "⭐", timeGroup: "morning", alarmEnabled: false,
  completed, rating, memo: "",
});
const state = (): State => ({
  entities: {}, outbox: [], conflicts: [], cursor: 0, timezone: "Asia/Seoul",
});
const snapshot = (
  habits: Habit[], history: Snapshot["history"] = {}, patch: Partial<State> = {},
): Snapshot => ({ day: today, habits, history, state: { ...state(), ...patch } });
const demo = (records: Habit[]): NonNullable<State["migration"]> => ({
  entities: records.map((h): Entity => ({
    key: entityKey("habit_entries", h.id, today), kind: "habit_entries",
    id: h.id, day: today, data: { ...h }, version: 0, deleted: false,
  })),
  issues: [], mapping: {},
  backup: {
    raw: {
      byeolharu_v1_habits: null,
      byeolharu_v1_history: null,
      byeolharu_v1_day: null,
    },
    capturedAt: "2026-11-17T01:00:00Z", sourceId: "source",
  },
});

describe("V3.2 growth calculation", () => {
  it.each([[0, 0], [1, 1], [2, 2], [3, 3], [5, 3]])(
    "counts %i completed habits as %i points",
    (count, expected) => {
      const result = calculateConstellationGrowth(
        snapshot(Array.from({ length: count }, (_, i) => habit(String(i)))),
      );
      expect(result.totalPoints).toBe(expected);
      expect(result.totalCompletedHabits).toBe(count);
    },
  );

  it("counts check-only and off-schedule completions", () => {
    const h = { ...habit("a", true, 0), repeatDays: [0] };
    expect(calculateConstellationGrowth(snapshot([h, habit("b", true, 5)])).totalPoints).toBe(2);
  });

  it("deduplicates IDs per day but counts separate dates", () => {
    const h = habit("same");
    expect(calculateConstellationGrowth(snapshot(
      [h, h], { "2026-11-16": [h, h] },
    ))).toMatchObject({ totalPoints: 2, totalCompletedHabits: 2 });
  });

  it("today's entry wins over the history copy and undo recalculates", () => {
    const history = { [today]: [habit("x")], "2026-11-16": [habit("y")] };
    expect(calculateConstellationGrowth(snapshot([habit("x", false)], history)).totalPoints).toBe(1);
    expect(calculateConstellationGrowth(snapshot([habit("x")], history)).totalPoints).toBe(2);
  });

  it("does not decay when a day has no practice", () => {
    expect(calculateConstellationGrowth(snapshot(
      [], { "2026-11-14": [habit("a")], "2026-11-15": [], "2026-11-16": [] },
    )).totalPoints).toBe(1);
  });

  it("maps derived points to Stage thresholds", () => {
    const history: Snapshot["history"] = {};
    for (let i = 1; i <= 7; i++) history[`2026-11-${String(i).padStart(2, "0")}`] = [habit(`h${i}`)];
    expect(getConstellationStage(calculateConstellationGrowth(snapshot([], history)).totalPoints).stage).toBe(2);
  });

  it("excludes unchanged seeded guest completions but counts new habits", () => {
    const seeded = [habit("a", true, 5), habit("b", true, 4), habit("c", true, 4)];
    const s = { migration: demo(seeded) };
    expect(isFreshGuestDemo({ ...state(), ...s })).toBe(true);
    expect(calculateConstellationGrowth(snapshot(seeded, {}, s)).totalPoints).toBe(0);
    expect(calculateConstellationGrowth(snapshot([...seeded, habit("new")], {}, s)).totalPoints).toBe(1);
  });

  it("counts sample only after changed record or explicit confirmation, not a title edit", () => {
    const h = habit("sample", true, 5);
    const s: Partial<State> = { migration: demo([h]) };
    expect(calculateConstellationGrowth(snapshot([{ ...h, title: "다른 이름" }], {}, s)).totalPoints).toBe(0);
    expect(calculateConstellationGrowth(snapshot([{ ...h, rating: 3 }], {}, s)).totalPoints).toBe(1);
    s.demoConfirmedDailyEntryKeys = [entityKey("habit_entries", h.id, today)];
    expect(calculateConstellationGrowth(snapshot([h], {}, s)).totalPoints).toBe(1);
  });

  it("does not suppress real legacy data resembling a sample", () => {
    const h = habit("x", true, 5);
    const migration = demo([h]);
    migration.backup.raw.byeolharu_v1_habits = "[]";
    expect(calculateConstellationGrowth(snapshot([h], {}, { migration })).totalPoints).toBe(1);
  });

  it.each([[6, 2], [19, 3], [49, 4], [99, 5], [199, 6]])(
    "announces only an earned Stage after %i points",
    (points, expectedStage) => {
      const history: Snapshot["history"] = {};
      for (let index = 1; index <= points; index++) {
        const day = new Date(Date.UTC(2026, 10, 17 - index)).toISOString().slice(0, 10);
        history[day] = [habit(`earlier-${index}`)];
      }
      const current = snapshot([habit("today", false)], history);
      expect(earnedStageFromCompletion(current, current.habits, habit("today"))).toBe(expectedStage);
      expect(earnedStageFromCompletion(current, current.habits, habit("today", false))).toBeNull();
      expect(earnedStageFromCompletion(current, [habit("today")], habit("today"))).toBeNull();
      expect(earnedStageFromCompletion(current, [habit("today", false), habit("other"), habit("third"), habit("fourth")], habit("today"))).toBeNull();
    },
  );

  it("recalculates after a date or account snapshot changes, without touching original history", () => {
    const guest = snapshot([], { "2026-11-16": [habit("a")] });
    const member = snapshot([], { "2026-11-16": [habit("a"), habit("b")] });
    expect(calculateConstellationGrowth(guest).totalPoints).toBe(1);
    expect(calculateConstellationGrowth(member).totalPoints).toBe(2);
    expect(calculateConstellationGrowth({ ...guest, day: "2026-11-16", habits: [] }).totalPoints).toBe(0);
    expect(calculateConstellationGrowth({ ...guest, history: { "2026-11-16": [] } }).totalPoints).toBe(0);
    expect(guest.history["2026-11-16"]).toHaveLength(1);
  });

  it("ignores malformed day strings without changing history", () => {
    const history = { "bad": [habit("wrong")], "2026-11-16": [habit("ok")] };
    const old = JSON.stringify(history);
    expect(calculateConstellationGrowth(snapshot([], history)).totalPoints).toBe(1);
    expect(JSON.stringify(history)).toBe(old);
  });
});

// Dated fixtures intentionally straddle the effective record day. Test the
// new rule independently from the legacy-stage tests above.
const newDay = "2026-12-08"; // Tuesday
function hybridSnapshot(habits: Habit[], history: Snapshot["history"] = {}, patch: Partial<State> = {}): Snapshot {
  return { ...snapshot(habits, history, patch), day: newDay };
}
function dailyHabits(completed: number, scheduled: number): Habit[] {
  return Array.from({ length: scheduled }, (_, i) => habit(`scheduled-${i}`, i < completed));
}

describe("V4.2 hybrid daily growth from 2026-12-08", () => {
  it.each([
    [0, 0, 0], [0, 10, 0], [1, 1, 3], [1, 2, 2], [2, 3, 2], [3, 3, 3],
    [1, 10, 1], [2, 10, 1], [3, 10, 2], [4, 10, 2], [5, 10, 3],
    [3, 5, 2], [2, 4, 2], [3, 4, 3], [5, 20, 3], [4, 100, 2],
  ])("%i of %i scheduled habits gives %i points", (done, planned, points) => {
    const growth = calculateConstellationGrowth(hybridSnapshot(dailyHabits(done, planned)));
    expect(growth.totalPoints).toBe(points);
    expect(growth.totalCompletedHabits).toBe(done);
  });

  it("excludes non-scheduled habits from the rate while honoring voluntary practice", () => {
    const off = (id: string, done = true): Habit => ({ ...habit(id, done), repeatDays: [1] });
    // One of two scheduled (Tuesday), plus three voluntary Monday habits.
    const result = calculateConstellationGrowth(hybridSnapshot([habit("a"), habit("b", false), off("c"), off("d"), off("e"), off("f", false)]));
    expect(result).toMatchObject({ totalPoints: 2, totalCompletedHabits: 4 });
    // Complete one of one genuinely scheduled habit; two pending off-day items don't lower the rate.
    expect(calculateConstellationGrowth(hybridSnapshot([habit("a"), off("b", false), off("c", false)])).totalPoints).toBe(3);
    expect(calculateConstellationGrowth(hybridSnapshot([off("a")])).totalPoints).toBe(1);
    expect(calculateConstellationGrowth(hybridSnapshot(Array.from({ length: 5 }, (_, i) => off(`off-${i}`)))).totalPoints).toBe(3);
    expect(calculateConstellationGrowth(hybridSnapshot([off("a", false)])).totalPoints).toBe(0);
  });

  it("uses exact rate tiers without display rounding and keeps ratings independent", () => {
    // 2/3 rounds to 67%, still below 70%; a 5-star rating never adds growth.
    expect(calculateConstellationGrowth(hybridSnapshot([habit("a", true, 5), habit("b", true, 0), habit("c", false, 5)])).totalPoints).toBe(2);
    expect(calculateConstellationGrowth(hybridSnapshot([habit("a", false, 5)])).totalPoints).toBe(0);
    // With 3/5, only 60%; completing 4/6 gives 66.6%, not 70%.
    expect(calculateConstellationGrowth(hybridSnapshot(dailyHabits(4, 6))).totalPoints).toBe(2);
    expect(calculateConstellationGrowth(hybridSnapshot(dailyHabits(4, 5))).totalPoints).toBe(3);
  });

  it("keeps old days on their former rule and uses each dated schedule after the cutoff", () => {
    const history = {
      "2026-12-07": dailyHabits(3, 10), // formerly 3, not reduced to 2
      [newDay]: dailyHabits(3, 10), // Tuesday, 2 under the new policy
    };
    const current = { ...snapshot([habit("new")], history), day: "2026-12-09" };
    expect(calculateConstellationGrowth(current).days).toEqual([
      { day: "2026-12-07", completedHabits: 3, points: 3 },
      { day: newDay, completedHabits: 3, points: 2 },
      { day: "2026-12-09", completedHabits: 1, points: 3 },
    ]);
    // Changing today's schedule does not reinterpret previous dated entries.
    const changed = { ...current, habits: [{ ...habit("new"), repeatDays: [2] }] };
    expect(calculateConstellationGrowth(changed).totalPoints).toBe(6);
    expect(calculateConstellationGrowth(current).totalPoints).toBe(8);
  });

  it("deduplicates scheduled and completed IDs; ignores stale today history", () => {
    const a = habit("a"), b = habit("b", false), c = habit("c", false);
    expect(calculateConstellationGrowth(hybridSnapshot([a, a, a, b, c], { [newDay]: [a, habit("stale")] })))
      .toMatchObject({ totalPoints: 1, totalCompletedHabits: 1 });
    expect(calculateConstellationGrowth(hybridSnapshot([a, a, b]))).toMatchObject({ totalPoints: 2, totalCompletedHabits: 1 });
  });

  it("excludes untouched sample completions from both the numerator and the denominator", () => {
    const samples = [habit("demo", true, 5), habit("new", false)];
    const migration = demo(samples);
    migration.entities = migration.entities.map(e => ({ ...e, day: newDay, key: entityKey("habit_entries", e.id, newDay) }));
    const state = { migration };
    expect(calculateConstellationGrowth(hybridSnapshot(samples, {}, state)).totalPoints).toBe(0);
    expect(calculateConstellationGrowth(hybridSnapshot([samples[0], habit("new")], {}, state))).toMatchObject({ totalPoints: 3, totalCompletedHabits: 1 });
    expect(calculateConstellationGrowth(hybridSnapshot([samples[0], habit("new")], {}, { ...state, demoConfirmedDailyEntryKeys: [entityKey("habit_entries", "demo", newDay)] })).totalPoints).toBe(3);
  });

  it("counts valid legacy null repeat metadata as daily and avoids throwing on malformed data", () => {
    const daily = { ...habit("legacy"), repeatDays: null } as unknown as Habit;
    const malformed = { ...habit("malformed"), repeatDays: "bad" } as unknown as Habit;
    expect(calculateConstellationGrowth(hybridSnapshot([daily])).totalPoints).toBe(3);
    expect(calculateConstellationGrowth(hybridSnapshot([malformed])).totalPoints).toBe(1);
    expect(calculateConstellationGrowth(hybridSnapshot([daily, { ...malformed, completed: false }])).totalPoints).toBe(1);
  });

  it("celebrates a multi-point threshold crossing, never a same-tier repeat or cancellation", () => {
    const history: Snapshot["history"] = Object.fromEntries(Array.from({ length: 4 }, (_, i) => [`2026-12-0${i + 1}`, [habit(`past-${i}`)]]));
    const current = hybridSnapshot(dailyHabits(4, 10), history);
    const fifth = { ...current.habits[4], completed: true };
    expect(calculateConstellationGrowth(current).totalPoints).toBe(6);
    expect(earnedStageFromCompletion(current, current.habits, fifth)).toBe(2);
    const after = current.habits.map(h => h.id === fifth.id ? fifth : h);
    expect(earnedStageFromCompletion(current, after, { ...after[5], completed: true })).toBeNull();
    expect(earnedStageFromCompletion(current, after, { ...fifth, completed: false })).toBeNull();
  });
});
