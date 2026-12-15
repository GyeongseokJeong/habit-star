import { describe, expect, it } from "vitest";
import { actualPracticeHistory, monthlyPracticeSummary } from "../lib/habits/practice-statistics";
import { dailyStarlight } from "../lib/habits/daily-starlight";
import { entityKey, stats, type Entity, type Habit, type History } from "../lib/habits/domain";
import type { State } from "../lib/habits/repository";

const day = "2026-12-07";
const nextDay = "2026-12-08";
const habit = (id: string, completed = true, rating = 5): Habit => ({
  id, title: id, icon: "⭐", timeGroup: "morning", alarmEnabled: false,
  completed, rating, memo: "",
});
function state(baseline: Habit[]): State {
  return {
    entities: {}, outbox: [], conflicts: [], cursor: 0, timezone: "Asia/Seoul",
    migration: {
      entities: baseline.map((h): Entity => ({
        key: entityKey("habit_entries", h.id, day), kind: "habit_entries",
        id: h.id, day, data: { ...h }, version: 0, deleted: false,
      })),
      issues: [], mapping: {},
      backup: {
        raw: { byeolharu_v1_habits: null, byeolharu_v1_history: null, byeolharu_v1_day: null },
        capturedAt: "2026-12-07T01:00:00Z", sourceId: "demo",
      },
    },
  };
}

describe("actual practice statistics", () => {
  it("filters only an untouched synthetic completion from every derived view", () => {
    const demo = habit("demo");
    const pending = habit("pending", false, 0);
    const checked = habit("check", true, 0);
    const rated = habit("rated", true, 3);
    const original = { [day]: [demo, pending, checked, rated] };
    const before = structuredClone(original);
    const s = state([demo]);
    const stateBefore = structuredClone(s);
    const actual = actualPracticeHistory(original, s);
    expect(actual[day]).toEqual([pending, checked, rated]);
    expect(stats(actual[day], day)).toMatchObject({ completed: 2, average: 3 });
    expect(dailyStarlight(actual[day], day)).toMatchObject({
      completedCount: 2, scheduledCount: 3, percent: (2 / 3) * 100,
    });
    expect(original).toEqual(before);
    expect(s).toEqual(stateBefore);
  });

  it("does not reinterpret a demo-only date as a real rest day", () => {
    const demo = habit("demo");
    const actual = actualPracticeHistory({ [day]: [demo], [nextDay]: [] }, state([demo]));
    expect(actual).not.toHaveProperty(day);
    expect(dailyStarlight(actual[day], day).state).toBe("unrecorded");
    expect(dailyStarlight(actual[nextDay], nextDay).state).toBe("rest");
  });

  it("honors an explicit confirmation, changed record, and later date, but not a name edit", () => {
    const demo = habit("demo");
    const s = state([demo]);
    const original = { [day]: [{ ...demo, title: "renamed" }], [nextDay]: [demo] };
    expect(actualPracticeHistory(original, s)).toEqual({ [nextDay]: [demo] });
    expect(actualPracticeHistory({ [day]: [{ ...demo, rating: 3 }] }, s)[day][0].rating).toBe(3);
    expect(actualPracticeHistory({ [day]: [{ ...demo, completed: false, rating: 0 }] }, s)[day][0].completed).toBe(false);
    s.demoConfirmedDailyEntryKeys = [entityKey("habit_entries", demo.id, day)];
    expect(actualPracticeHistory(original, s)).toEqual(original);
  });

  it("keeps ordinary and legacy-imported records unchanged even with matching IDs or titles", () => {
    const demo = habit("demo");
    const original: History = { [day]: [demo] };
    const s = state([demo]);
    s.migration!.backup.raw.byeolharu_v1_habits = "[]";
    expect(actualPracticeHistory(original, s)).toBe(original);
    expect(actualPracticeHistory(original, undefined)).toBe(original);
  });
});

describe("monthly practice footprint", () => {
  it("uses historical schedule and habit identity, includes zero-star checks, and excludes future/other months", () => {
    const history: History = {
      "2026-11-28": [
        { ...habit("read", true, 0), title: "독서 20분", icon: "📖" },
        habit("water", true, 4),
        habit("not-done", false, 2), // Rated but not completed: existing average policy.
      ],
      "2026-11-01": [
        { ...habit("read", true, 5), title: "독서", icon: "📚" },
        habit("water", true, 3),
        habit("archived", true, 5),
        { ...habit("not-scheduled"), repeatDays: [1] }, // Sunday.
      ],
      "2026-11-15": [habit("read", true, 4), habit("walk", true, 4)],
      "2026-11-18": [],
      "2026-11-29": [habit("future")],
      "2026-10-31": [habit("other-month")],
      "2026-12-01": [habit("other-month")],
    };
    const before = structuredClone(history);
    const result = monthlyPracticeSummary(history, 2026, 10, "2026-11-28");
    expect(result).toEqual({
      hasStarted: true, recordedDays: 3, averageRating: 27 / 7, totalCompleted: 7,
      topHabits: [
        { id: "read", title: "독서 20분", icon: "📖", completedCount: 3 },
        { id: "water", title: "water", icon: "⭐", completedCount: 2 },
        { id: "archived", title: "archived", icon: "⭐", completedCount: 1 },
      ],
      otherCompleted: 1,
    });
    expect(history).toEqual(before);
  });

  it("separates same-title habits and chooses a stable top three regardless of input order", () => {
    const rows = ["d", "b", "a", "c"].map(id => ({ ...habit(id), title: "독서" }));
    const history = { "2026-11-01": rows };
    const result = monthlyPracticeSummary(history, 2026, 10, "2026-11-02");
    expect(result.topHabits.map(h => h.id)).toEqual(["a", "b", "c"]);
    expect(result.totalCompleted).toBe(4);
    expect(result.otherCompleted).toBe(1);
    expect(monthlyPracticeSummary({ "2026-11-01": [...rows].reverse() }, 2026, 10, "2026-11-02")).toEqual(result);
  });

  it("uses actual-history provenance and includes an explicitly confirmed demo only after interaction", () => {
    const demo = habit("demo");
    const s = state([demo]);
    const original = { [day]: [demo], [nextDay]: [demo] };
    const before = monthlyPracticeSummary(actualPracticeHistory(original, s), 2026, 11, day);
    expect(before).toMatchObject({ totalCompleted: 0, topHabits: [], recordedDays: 0 });
    s.demoConfirmedDailyEntryKeys = [entityKey("habit_entries", demo.id, day)];
    const confirmed = monthlyPracticeSummary(actualPracticeHistory(original, s), 2026, 11, day);
    expect(confirmed).toMatchObject({ totalCompleted: 1, topHabits: [{ id: "demo", completedCount: 1 }] });
  });

  it("distinguishes empty months, future months, and the year boundary", () => {
    const history = { "2026-12-31": [habit("dec")], "2027-01-01": [habit("jan")] };
    const today = "2027-01-01";
    expect(monthlyPracticeSummary(history, 2026, 11, today)).toMatchObject({
      hasStarted: true, totalCompleted: 1, topHabits: [{ id: "dec" }], otherCompleted: 0,
    });
    expect(monthlyPracticeSummary(history, 2027, 0, today)).toMatchObject({
      hasStarted: true, totalCompleted: 1, topHabits: [{ id: "jan" }], otherCompleted: 0,
    });
    expect(monthlyPracticeSummary(history, 2026, 10, today)).toEqual({
      hasStarted: true, recordedDays: 0, averageRating: null, totalCompleted: 0, topHabits: [], otherCompleted: 0,
    });
    expect(monthlyPracticeSummary(history, 2027, 1, today)).toMatchObject({
      hasStarted: false, totalCompleted: 0, topHabits: [],
    });
  });
});
