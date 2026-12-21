import { expect, it } from "vitest";
import {
  calendarReturn,
  rememberTab,
  openAnnual,
  seen,
  seenKey,
  rememberOpen,
} from "../components/recap-preferences";
import { RecapCache } from "../components/use-recap-card";
import {
  archiveArt,
  calendarGrowth,
} from "../lib/constellation/calendar-growth";
import { entityKey } from "../lib/habits/domain";
import type { State } from "../lib/habits/repository";

it("keeps arrival, return hint and tab state separate even without device storage", () => {
  const guest = "guest",
    member = "member:test";
  rememberOpen(seenKey(guest, "2026-12"));
  expect(seen(seenKey(member, "2026-12"))).toBe(false);
  expect(seen(seenKey(guest, "2026"))).toBe(false);
  expect(calendarReturn(guest, "2027-01-01").hintUntil).toBeGreaterThan(0);
  expect(calendarReturn(guest, "2027-01-02").hintUntil).toBe(0);
  expect(calendarReturn(member, "2027-01-01").hintUntil).toBeGreaterThan(0);
  rememberTab(guest, true);
  expect(openAnnual(guest, [])).toBe(true);
  expect(openAnnual(member, [])).toBe(false);
  expect(openAnnual(guest, ["2026-12"])).toBe(false);
  expect(openAnnual(member, ["2026-12", "2026"])).toBe(true);
});
it("chooses the higher-scoring growth and updates both periods after a correction", () => {
  const dates = [
    "2026-11-28",
    "2026-11-29",
    "2026-11-30",
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
  ];
  const state = {
    entities: Object.fromEntries(
      [0, 1, 3].map((i) => {
        const day = dates[i];
        return [
          entityKey("days", day, day),
          { day, kind: "days", data: { constellationOwner: "whale" } },
        ];
      }),
    ),
  } as unknown as State;
  const summary = (points: number[], period: string) => {
    const days = points.map((p, i) => ({
      day: dates[i],
      points: p,
      completedHabits: 1,
    }));
    return calendarGrowth(
      state,
      {
        days,
        totalPoints: points.reduce((a, b) => a + b, 0),
        totalCompletedHabits: days.length,
      },
      period,
      "2027-01-01",
    );
  };
  const before = [3, 3, 3, 1, 3, 1],
    after = before.slice(0, -1);
  const key = seenKey("correction", "2026-12");
  rememberOpen(key);
  const m = summary(before, "2026-12"),
    revised = summary(after, "2026-12");
  expect(m.items.map((i) => i.art.stage)).toEqual([2, 2]);
  expect(archiveArt(m.items, false)?.id).toBe("deer");
  expect(archiveArt(revised.items, false)?.id).toBe("whale");
  expect([m.points, revised.points]).toEqual([5, 4]);
  expect([
    summary(before, "2026").points,
    summary(after, "2026").points,
  ]).toEqual([14, 13]);
  expect(seen(key)).toBe(true);
});
it("limits retained PNGs to three per cache and skips oversized files", () => {
  const cache = new RecapCache();
  const small = new Blob(["png"], { type: "image/png" });
  for (const key of ["jan", "feb", "mar", "apr"]) cache.remember(key, small);
  expect(cache.get("jan")).toBeUndefined();
  expect(cache.get("feb")).toBe(small);
  expect(new RecapCache().get("apr")).toBeUndefined();
  cache.remember("big", new Blob([new Uint8Array(4 * 1024 * 1024 + 1)]));
  expect(cache.get("big")).toBeUndefined();
  expect(cache.get("feb")).toBe(small);
});
