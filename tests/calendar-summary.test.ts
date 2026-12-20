import { it, expect } from "vitest";
import { calendarSummary, monthWeeks } from "@/lib/habits/calendar-summary";
import type { WeeklyBook } from "@/lib/habits/weekly";
import type { Habit } from "@/lib/habits/domain";
const day = "2026-12-01";
const habit = (id: string, completed = true) =>
  ({
    id,
    title: id,
    icon: "🌱",
    completed,
    alarmEnabled: false,
    timeGroup: "day",
    rating: 0,
    memo: "",
  }) as Habit;
const book = {
  definitions: new Map([
    ["goal", 1],
    ["limit", 1],
  ]),
  definition: (id: string) =>
    ["limit", "goal"].includes(id)
      ? { rule: { mode: id }, settings: habit(id) }
      : undefined,
  daily: (id: string, d: string) =>
    ["limit", "goal"].includes(id)
      ? {
          count:
            d === day
              ? id === "goal"
                ? 3
                : 2
              : d === "2026-12-02" && id === "limit"
                ? 1
                : 0,
        }
      : undefined,
} as unknown as WeeklyBook;
it("counts goal repetitions once per event and never counts limits, future or duplicate daily rows", () => {
  const r = calendarSummary(
    {
      [day]: [habit("A"), habit("B", false), habit("goal")],
      "2026-12-03": [habit("C")],
    },
    book,
    "2026-12",
    "2026-12-02",
  );
  expect(r).toMatchObject({
    days: 1,
    total: 4,
    daily: 1,
    goals: 3,
    percent: 50,
    planned: 2,
  });
  expect(r.rows.get("limit:limit")?.count).toBe(3);
  expect(r.ordinary.map((x) => x.id)).toEqual(["A", "B"]);
});
it("keeps goal-only days and does not invent a daily denominator", () => {
  expect(calendarSummary({}, book, "2026-12", day)).toMatchObject({
    days: 1,
    total: 3,
    percent: null,
    starts: ["2026-11-30"],
  });
});
it("enumerates all six Monday rows and excludes future months", () => {
  expect(calendarSummary({}, book, "2026-11", day).starts).toHaveLength(6);
  expect(calendarSummary({}, book, "2027-01", day).list).toEqual([]);
});

it("matches four through six calendar rows across month and year boundaries", () => {
  expect(monthWeeks("2027-02")).toHaveLength(4);
  expect(monthWeeks("2026-11")).toHaveLength(6);
  expect(monthWeeks("2027-01")[0]).toEqual("2026-12-28");
});
