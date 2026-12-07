import { describe, expect, it } from "vitest";
import { actualPracticeHistory } from "../lib/habits/practice-statistics";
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
      completedCount: 2, scheduledCount: 3, percent: 20,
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
