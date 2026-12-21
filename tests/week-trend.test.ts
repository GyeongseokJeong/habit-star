import { expect, it } from "vitest";
import { streak, summarizeGoals, weekRange } from "@/lib/habits/week-trend";
import type { Week } from "@/lib/habits/weekly";
import { addCalendarDays } from "@/lib/habits/record-day";
const goal = { mode: "goal", n: 3, once: false } as const;
it("does not turn missing or exempt goals into failure", () => {
  const other = [
    { rule: goal, status: "exempt" },
    { rule: { ...goal, mode: "limit" }, status: "confirmed" },
  ] as const;
  expect(summarizeGoals([...other]).percent).toBeNull();
  expect(
    summarizeGoals([...other, { rule: goal, status: "missed" }]).percent,
  ).toBe(0);
  expect(
    summarizeGoals([
      ...other,
      { rule: goal, status: "achieved" },
      { rule: goal, status: "missed" },
    ]).percent,
  ).toBe(50);
});
it("counts beyond the chart and stops at a gap", () => {
  const week = (_: string, start: string) =>
    start < "2026-11-23"
      ? undefined
      : ({ rule: goal, habit: "run", status: "achieved", start } as Week);
  expect(
    streak(
      { week },
      week("run", addCalendarDays("2026-11-23", 35))!,
      "2027-01-04",
    ),
  ).toBe(6);
  expect(weekRange("2026-12-28", "2027-01-04")).toBe("2026.12.28 – 01.03");
});
