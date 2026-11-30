import { describe, expect, it } from "vitest";
import { calendarDayKey, recordDayKey, recordClockMinutes } from "../lib/habits/record-day.js";

describe("05:00 record-day policy", () => {
  it.each([
    ["2026-11-30T23:59:59+09:00", "2026-11-30"],
    ["2026-12-01T00:00:00+09:00", "2026-11-30"],
    ["2026-12-01T04:59:59.999+09:00", "2026-11-30"],
    ["2026-12-01T05:00:00+09:00", "2026-12-01"],
    ["2027-01-01T01:00:00+09:00", "2026-12-31"],
    ["2028-03-01T01:00:00+09:00", "2028-02-29"],
  ])("maps %s to %s without changing the civil date", (instant, day) => {
    expect(recordDayKey(new Date(instant), "Asia/Seoul")).toBe(day);
  });
  it("keeps civil dates separate for calendar display", () => {
    const instant = new Date("2026-12-01T01:00:00+09:00");
    expect(calendarDayKey(instant, "Asia/Seoul")).toBe("2026-12-01");
    expect(recordDayKey(instant, "Asia/Seoul")).toBe("2026-11-30");
    expect(recordDayKey(new Date("2026-12-01T06:00:00Z"), "America/Los_Angeles")).toBe("2026-11-30");
    expect(recordDayKey(new Date(2026, 11, 1, 4, 59))).toBe("2026-11-30");
  });
  it.each([
    ["2026-03-08T04:59:59-04:00", "2026-03-07"],
    ["2026-03-08T05:00:00-04:00", "2026-03-08"],
    ["2026-11-01T01:30:00-04:00", "2026-10-31"],
    ["2026-11-01T01:30:00-05:00", "2026-10-31"],
    ["2026-11-01T04:59:59-05:00", "2026-10-31"],
    ["2026-11-01T05:00:00-05:00", "2026-11-01"],
  ])("uses wall clock through DST at %s", (instant, day) => {
    expect(recordDayKey(new Date(instant), "America/New_York")).toBe(day);
  });
  it("compares clock times in record-day order", () => {
    expect(recordClockMinutes("01:00")).toBeGreaterThan(recordClockMinutes("23:59"));
    expect(recordClockMinutes("05:00")).toBeLessThan(recordClockMinutes("04:59"));
  });
});
