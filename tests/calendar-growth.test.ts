import { it, expect } from "vitest";
import {
  calendarGrowth,
  archiveArt,
} from "@/lib/constellation/calendar-growth";
import { BASE_COLLECTIONS } from "@/lib/constellation/collections";
import { entityKey } from "@/lib/habits/domain";
import type { State } from "@/lib/habits/repository";

it("attributes only recorded points through the target month to their locked owners", () => {
  const other = BASE_COLLECTIONS.find((c) => c.id !== "deer")!.id;
  const day = "2026-12-02";
  const state = {
    entities: {
      [entityKey("days", day, day)]: {
        day,
        kind: "days",
        data: { constellationOwner: other },
      },
    },
  } as unknown as State;
  const days = [
    "2026-11-28",
    "2026-11-29",
    "2026-12-01",
    day,
    "2026-12-03",
    "2027-01-01",
  ].map((date, i) => ({
    day: date,
    completedHabits: 1,
    points: i === 2 ? 1 : 3,
  }));
  const growth = { days, totalPoints: 16, totalCompletedHabits: 6 };
  expect(calendarGrowth(state, growth, "2026", "2027-01-01")).toMatchObject({
    points: 13,
    items: [
      { id: "deer", points: 10 },
      { id: other, points: 3 },
    ],
  });
  const r = calendarGrowth(state, growth, "2026-12", day);
  expect(r.points).toBe(4);
  expect(r.items).toMatchObject([
    { id: other, points: 3, before: 1, art: { stage: 1 } },
    { id: "deer", points: 1, before: 1, art: { stage: 2 } },
  ]);
  expect(archiveArt(r.items, false)?.id).toBe("deer");
  expect(archiveArt(r.items, true)?.id).toBe(other);
  expect(archiveArt([r.items[0]], false)).toBeUndefined();
  expect(calendarGrowth(state, growth, "2026-11", "2027-01-01").points).toBe(6);
  expect(calendarGrowth(state, growth, "2026-10", day)).toEqual({
    points: 0,
    items: [],
  });
});

it("groups repeated owners by actual earning spans and breaks equal-point ties by last credit", () => {
  const dates = [
    "2026-12-03",
    "2026-12-08",
    "2026-12-09",
    "2026-12-15",
    "2026-12-23",
  ];
  const state = {
    entities: Object.fromEntries(
      dates.map((day, i) => [
        entityKey("days", day, day),
        {
          kind: "days",
          day,
          data: { constellationOwner: i === 1 || i === 2 ? "whale" : "deer" },
        },
      ]),
    ),
  } as unknown as State;
  const days = dates.map((day, i) => ({
    day,
    points: [1, 1, 2, 2, 0][i],
    completedHabits: 1,
  }));
  const result = calendarGrowth(
    state,
    { days, totalPoints: 6, totalCompletedHabits: 5 },
    "2026-12",
    "2027-01-02",
  );
  expect(result.points).toBe(6);
  expect(result.items).toMatchObject([
    {
      id: "deer",
      points: 3,
      ranges: [
        { from: dates[0], to: dates[0] },
        { from: dates[3], to: dates[3] },
      ],
    },
    { id: "whale", points: 3, ranges: [{ from: dates[1], to: dates[2] }] },
  ]);
});
