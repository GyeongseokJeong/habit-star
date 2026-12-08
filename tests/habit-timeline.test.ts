import { describe, expect, it } from "vitest";
import { buildHabitTimelines } from "../lib/habits/habit-timeline";
import type { Habit, History } from "../lib/habits/domain";

const habit = (id: string, patch: Partial<Habit> = {}): Habit => ({
  id, title: "독서", icon: "📖", timeGroup: "night", alarmEnabled: false,
  completed: true, rating: 4, memo: "", ...patch,
});

describe("habit timeline", () => {
  it("groups by identity, keeps archived records, and uses current metadata for renamed habits", () => {
    const history: History = {
      "2026-11-01": [habit("a", { title: "옛 이름", memo: "첫째 줄\n둘째 줄" }), habit("b")],
      "2026-10-30": [habit("a", { completed: true, rating: 0 }), habit("retired", { title: "이전 습관" })],
      "2025-12-31": [habit("retired", { title: "이전 이름" })],
      "2026-11-21": [habit("a", { completed: false, rating: 0, memo: "  메모만  " })],
      "2026-11-22": [habit("empty", { completed: false, rating: 0, memo: "  " })],
      "2026-11-29": [habit("future")],
      "2026-02-30": [habit("invalid")],
    };
    const current = [habit("a", { title: "독서", icon: "📚" }), habit("b"), habit("empty")];
    const before = structuredClone({ history, current });
    const timelines = buildHabitTimelines(history, current, "2026-11-28");
    expect(timelines.map(item => item.id).sort()).toEqual(["a", "b", "retired"]);
    expect(timelines.find(item => item.id === "a")).toEqual({
      id: "a", title: "독서", icon: "📚", isCurrent: true,
      records: [
        { day: "2026-11-21", completed: false, rating: 0, memo: "  메모만  " },
        { day: "2026-11-01", completed: true, rating: 4, memo: "첫째 줄\n둘째 줄" },
        { day: "2026-10-30", completed: true, rating: 0, memo: "" },
      ],
    });
    expect(timelines.find(item => item.id === "retired")).toMatchObject({
      isCurrent: false, title: "이전 습관",
      records: [{ day: "2026-10-30" }, { day: "2025-12-31" }],
    });
    expect({ history, current }).toEqual(before);
  });

  it("keeps explicit rating-only and memo-only observations without adding missed days", () => {
    const records = buildHabitTimelines({
      "2026-11-24": [habit("a", { completed: false, rating: 0, memo: "메모" })],
      "2026-11-23": [habit("a", { completed: false, rating: 3 })],
      "2026-11-22": [habit("a", { completed: false, rating: 0 })],
      "2026-11-21": [],
    }, [], "2026-11-24");
    expect(records[0].records.map(record => [record.day, record.completed, record.rating])).toEqual([
      ["2026-11-24", false, 0], ["2026-11-23", false, 3],
    ]);
    expect(buildHabitTimelines({}, [], "")).toEqual([]);
  });
});
