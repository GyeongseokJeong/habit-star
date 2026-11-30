import { describe, expect, it } from "vitest";
import { countEarlierPendingHabits, countOtherPendingHabits, currentTimeGroup, initialRoutineTab, startupDataReady } from "../lib/habits/time-tab";

const at = (hour: number, minute = 0) =>
  new Date(`2026-11-19T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+09:00`);

describe("smart startup routine tabs", () => {
  it.each([
    [4, 59, "night"],
    [5, 0, "morning"],
    [10, 59, "morning"],
    [11, 0, "day"],
    [16, 59, "day"],
    [17, 0, "night"],
    [23, 59, "night"],
    [0, 0, "night"],
  ] as const)("maps %s:%s to %s in Asia/Seoul", (h, m, expected) => {
    expect(currentTimeGroup(at(h, m), "Asia/Seoul")).toBe(expected);
  });

  it("uses member timezone instead of device timezone", () => {
    const utcNoon = new Date("2026-11-19T14:30:00Z");
    expect(currentTimeGroup(utcNoon, "Asia/Seoul")).toBe("night");
    expect(currentTimeGroup(utcNoon, "America/Los_Angeles")).toBe("morning");
  });

  it("shows all instead of an empty current period", () => {
    expect(initialRoutineTab(at(8), [{ timeGroup: "night" }], "Asia/Seoul")).toBe("all");
    expect(initialRoutineTab(at(8), [], "Asia/Seoul")).toBe("all");
    expect(initialRoutineTab(at(8), [{ timeGroup: "morning" }], "Asia/Seoul")).toBe("morning");
  });

  it("handles a DST-shifting configured timezone using Intl", () => {
    const instant = new Date("2026-07-19T13:00:00Z");
    expect(currentTimeGroup(instant, "America/Los_Angeles")).toBe("morning");
  });
  it("does not resolve a fresh member until the cloud snapshot and today entries exist", () => {
    const state = { hydrated: false };
    const snapshot = {
      day: "2026-11-19",
      history: {} as Record<string, never[]>,
      state,
    };
    expect(startupDataReady(false, snapshot)).toBe(true);
    expect(startupDataReady(true, snapshot)).toBe(false);
    state.hydrated = true;
    expect(startupDataReady(true, snapshot)).toBe(false);
    snapshot.history["2026-11-19"] = [];
    expect(startupDataReady(true, snapshot)).toBe(true);
  });

});

describe("elapsed time-group reminder visibility", () => {
  const habits = [
    { timeGroup: "morning" as const, completed: false, label: "morning pending" },
    { timeGroup: "day" as const, completed: false, label: "day pending" },
    { timeGroup: "night" as const, completed: false, label: "night pending" },
  ];

  it("never previews future groups and treats after midnight as the same record day", () => {
    expect(countEarlierPendingHabits("morning", habits, 8)).toBe(0);
    expect(countEarlierPendingHabits("day", habits, 10)).toBe(0);
    expect(countEarlierPendingHabits("night", habits, 2)).toBe(2);
    expect(countEarlierPendingHabits("all", habits, 23)).toBe(0);
    expect(countEarlierPendingHabits("matrix", habits, 23)).toBe(0);
  });

  it("only counts prior time groups, never the selected or future group", () => {
    expect(countEarlierPendingHabits("day", habits, 11)).toBe(1);
    expect(countEarlierPendingHabits("night", habits, 17)).toBe(2);
    expect(countEarlierPendingHabits("night", habits, 23)).toBe(2);
    expect(countEarlierPendingHabits("morning", habits, 23)).toBe(0);
  });

  it("counts pending by today's held completion state without mutating input", () => {
    const completedIds = new Set(["morning pending"]);
    const before = JSON.stringify(habits);
    expect(countEarlierPendingHabits("night", habits, 21, h => h.completed || completedIds.has(h.label))).toBe(1);
    expect(JSON.stringify(habits)).toBe(before);
    expect(countEarlierPendingHabits("night", habits.map(h => ({ ...h, completed: true })), 21)).toBe(0);
  });

  it("fails closed on invalid hours rather than inventing a missed period", () => {
    expect(countEarlierPendingHabits("night", habits, Number.NaN)).toBe(0);
    expect(countEarlierPendingHabits("night", habits, -1)).toBe(0);
    expect(countEarlierPendingHabits("night", habits, 24)).toBe(0);
    expect(countEarlierPendingHabits("night", habits, 17.5)).toBe(0);
  });
});

describe("completed time-tab navigation", () => {
  const habits = [
    { timeGroup: "morning" as const, completed: true, id: "morning-done" },
    { timeGroup: "day" as const, completed: true, id: "day-done" },
    { timeGroup: "night" as const, completed: false, id: "night-pending" },
    { timeGroup: "night" as const, completed: false, id: "night-pending-2" },
  ];

  it("counts later night habits when the daytime routine is completed", () => {
    expect(countOtherPendingHabits("day", habits)).toBe(2);
    expect(countOtherPendingHabits("morning", habits)).toBe(2);
  });
  it("does not suggest a link on the All/Calendar tabs, or when none remain", () => {
    expect(countOtherPendingHabits("all", habits)).toBe(0);
    expect(countOtherPendingHabits("matrix", habits)).toBe(0);
    expect(countOtherPendingHabits("night", habits)).toBe(0);
    expect(countOtherPendingHabits("day", habits.map((h) => ({ ...h, completed: true })))).toBe(0);
  });
  it("respects held completion and never mutates scheduled records", () => {
    const before = JSON.stringify(habits);
    const held = new Set(["night-pending"]);
    expect(countOtherPendingHabits("day", habits, (h) => h.completed || held.has(h.id))).toBe(1);
    expect(JSON.stringify(habits)).toBe(before);
  });
  it("also counts earlier unfinished routines, not unfinished items in the selected group", () => {
    const mixed = [
      { timeGroup: "morning" as const, completed: false },
      { timeGroup: "day" as const, completed: true },
      { timeGroup: "night" as const, completed: false },
    ];
    expect(countOtherPendingHabits("day", mixed)).toBe(2);
    expect(countOtherPendingHabits("morning", mixed)).toBe(1);
  });
});
