import { it, expect } from "vitest";
import { dailyRange, prioritize, weeklyPreview } from "@/lib/habits/review";
import type { Habit } from "@/lib/habits/domain";
it("weights the seven closed days by schedule, distinguishing unknown, rest and zero", () => {
  const h = (completed: boolean) => ({ completed }) as Habit;
  const result = dailyRange(
    {
      "2026-12-14": [h(true)],
      "2026-12-15": [h(false), h(false)],
      "2026-12-16": [],
      "2026-12-21": [h(true)],
    },
    "2026-12-21",
    "2026-12-14",
  );
  expect(result).toMatchObject({ completedCount: 1, scheduledCount: 3 });
  expect(result.columns.map((c) => c.state)).toEqual([
    "scheduled",
    "scheduled",
    "rest",
    ...Array(4).fill("unrecorded"),
  ]);
});
it("keeps pins first and limits pending entries only in the preview", () => {
  const waiting = new Set(["a", "b", "c"]);
  const rows = prioritize(
    ["a", "b", "c", "d", "e"].map((id) => ({ id })),
    ["b", "c", "d"],
    waiting,
  );
  expect(rows.map((r) => r.id)).toEqual(["b", "c", "d", "a", "e"]);
  expect(weeklyPreview(rows, waiting).map((r) => r.id)).toEqual(["b", "d"]);
});

it("opens Monday on the record week and excludes future, missing and filtered records", () => {
  const h = (id: string, completed: boolean) => ({ id, completed }) as Habit;
  const range = dailyRange(
    {
      "2026-12-20": [h("a", false)],
      "2026-12-21": [h("a", true), h("b", false)],
      "2026-12-22": [h("a", false)],
    },
    "2026-12-21",
    undefined,
    new Set(["a"]),
  );
  expect(range).toMatchObject({ completedCount: 1, scheduledCount: 1 });
  expect(range.columns[0].day).toBe("2026-12-21");
  expect(range.columns.filter((c) => c.future)).toHaveLength(6);
});
