import { expect, it } from "vitest";
import {
  closedPeriod,
  previousMonth,
  annualSummary,
  monthHighlight,
} from "@/lib/habits/recap";
import type { Habit } from "@/lib/habits/domain";
import type { WeeklyBook } from "@/lib/habits/weekly";
const habit = (id: string) =>
  ({ id, title: id, icon: "🌱", completed: true }) as Habit;
const book = {
  definitions: new Map([
    ["goal", 1],
    ["limit", 1],
  ]),
  definition: (id: string) => ({ rule: { mode: id }, settings: habit(id) }),
  daily: (id: string, day: string) =>
    ["goal", "limit"].includes(id)
      ? { count: day === "2024-03-01" ? (id === "goal" ? 3 : 10) : 0 }
      : undefined,
} as unknown as WeeklyBook;
it("uses the effective record date at year rollover", () => {
  for (const p of ["2026", "2026-12"]) {
    expect(closedPeriod(p, "2026-12-31")).toBe(false);
    expect(closedPeriod(p, "2027-01-01")).toBe(false);
    expect(closedPeriod(p, "2027-01-02")).toBe(true);
  }
  expect(closedPeriod("2027-13", "2028-01-01")).toBe(false);
  expect(previousMonth("2027-01")).toBe("2026-12");
  expect(annualSummary({}, book, "2027", "2027-12-31")).toBeNull();
});
it("counts distinct days, carries per-habit streaks across leap February and excludes limits", () => {
  const h = habit("walk");
  const r = annualSummary(
    {
      "2023-12-31": [h],
      "2024-02-28": [h],
      "2024-02-29": [h],
      "2024-03-01": [h, habit("read")],
      "2024-03-02": [habit("read")],
      "2024-03-04": [h],
      "2025-01-01": [h],
    },
    book,
    "2024",
    "2025-01-02",
  )!;
  expect(r).toMatchObject({
    days: 5,
    total: 9,
    peak: 3,
    longest: { title: "walk", length: 3 },
  });
  expect(r.months).toHaveLength(12);
  expect(monthHighlight(r.months[2].stats)?.count).toBe(2);
  expect(monthHighlight(r.months[0].stats)).toBeUndefined();
  expect(annualSummary({}, book, "2023", "2024-01-02")).toMatchObject({
    days: 0,
    total: 0,
    peak: 0,
    longest: undefined,
  });
});
