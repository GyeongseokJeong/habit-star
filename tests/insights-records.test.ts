import { expect, it, vi } from "vitest";
import { WeeklyBook } from "@/lib/habits/weekly";
import { LocalRepository } from "@/lib/habits/repository";
import { project, recovery } from "@/lib/insights/records";
import { discoveries, weekNumber } from "@/lib/insights/discovery";
import { addCalendarDays as shift } from "@/lib/habits/record-day";
const settings = (id: string) => ({
  id,
  title: id,
  icon: "🌱",
  timeGroup: "day" as const,
  alarmEnabled: false,
});
const h = { ...settings("a"), completed: false, memo: "", rating: 0 };
const monday = "2026-12-07";
it("separates absence, memo and inference; includes only closed weeks and keeps memo content private", () => {
  const data = project(
    {
      [monday]: [h],
      [shift(monday, 1)]: [
        { ...h, memo: "private" },
        { ...h, id: "b", completed: true },
      ],
      [shift(monday, 2)]: [h, { ...h, id: "b", completed: true }],
    },
    [h],
    new WeeklyBook({ entities: {} }),
    shift(monday, 8),
  );
  expect(data.rows[0].values.slice(-7, -4)).toEqual([null, null, 0]);
  expect(data.days.at(-1)).toBe("2026-12-13");
  expect(JSON.stringify(data)).not.toContain("private");
});
it("reads weekly policy from committed facts; zero limit and actual over day", async () => {
  vi.setSystemTime(new Date(monday + "T12:00:00"));
  const repo = new LocalRepository("guest:" + crypto.randomUUID(), () => [], {
    getItem: () => null,
  });
  try {
    await repo.initialize();
    const id = crypto.randomUUID();
    await repo.weekly(
      {
        type: "save",
        settings: settings(id),
        rule: { mode: "limit", once: true, n: 0 },
      },
      monday,
    );
    await repo.weekly(
      { type: "add", habit: id, day: monday, id: crypto.randomUUID() },
      monday,
    );
    const s = await repo.state(),
      before = JSON.stringify(s);
    const data = project({}, [], new WeeklyBook(s), shift(monday, 10));
    expect(data.rows[0].periods.at(-1)).toMatchObject({
      hit: -1,
      over: 0,
      status: "over",
    });
    expect(JSON.stringify(s)).toEqual(before);
  } finally {
    repo.close();
    vi.useRealTimers();
  }
});
it("counts a recovery spanning the period midpoint once and rotates unchanged findings", () => {
  const days = Array.from({ length: 84 }, (_, i) => shift(monday, i - 84));
  const data = project(
    Object.fromEntries(
      days.map((d, i) => [
        d,
        [
          { ...h, completed: ![8, 20, 41, 60, 77].includes(i) },
          { ...h, id: "b", completed: true },
        ],
      ]),
    ),
    [h],
    new WeeklyBook({ entities: {} }),
    monday,
  );
  expect(recovery(data.rows[0])).toHaveLength(5);
  const first = discoveries(data, [], []);
  expect(first).toHaveLength(1);
  expect(
    discoveries(data, [], [{ ...first[0], week: weekNumber(days[0]) - 1 }]),
  ).toHaveLength(0);
});

it("retains a later recorded crossing after a gap and confirmed zero days with notes", async () => {
  vi.setSystemTime(new Date(monday + "T12:00:00"));
  const repo = new LocalRepository("guest:" + crypto.randomUUID(), () => [], {
    getItem: () => null,
  });
  const exceeded = crypto.randomUUID(),
    confirmed = crypto.randomUUID();
  const day = shift(monday, 1),
    next = shift(monday, 7);
  try {
    await repo.initialize();
    for (const id of [exceeded, confirmed])
      await repo.weekly(
        {
          type: "save",
          settings: settings(id),
          rule: { mode: "limit", once: true, n: 0 },
        },
        monday,
      );
    vi.setSystemTime(new Date(day + "T12:00:00"));
    await repo.ensureDay();
    await repo.weekly(
      { type: "add", habit: exceeded, day, id: crypto.randomUUID() },
      day,
    );
    const revision = new WeeklyBook(await repo.state()).daily(
      confirmed,
      day,
    )!.revision;
    await repo.weekly(
      {
        type: "edit",
        habit: confirmed,
        day,
        revision,
        count: 0,
        rating: 0,
        memo: "note",
      },
      day,
    );
    vi.setSystemTime(new Date(next + "T12:00:00"));
    await repo.ensureDay();
    const book = new WeeklyBook(await repo.state());
    const before = project({}, [], book, next);
    const x = before.rows.find((r) => r.id === exceeded)!;
    expect(x.values.slice(-7, -5)).toEqual([null, 1]);
    expect(x.periods.at(-1)?.over).toBe(1);
    expect(
      before.rows.find((r) => r.id === confirmed)!.values.at(-6),
    ).toBeNull();
    const { proof } = book.week(confirmed, monday, next)!;
    await repo.weekly(
      {
        type: "confirm",
        week: monday,
        selected: [{ habit: confirmed, proof }],
      },
      next,
    );
    const after = project({}, [], new WeeklyBook(await repo.state()), next);
    expect(
      after.rows.find((r) => r.id === confirmed)!.values.slice(-7),
    ).toEqual(Array(7).fill(0));
  } finally {
    repo.close();
    vi.useRealTimers();
  }
});

it("expands scheduled habits to 24 closed weeks without counting rest days as failures", () => {
  const book = new WeeklyBook({ entities: {} });
  const scheduled = { ...h, repeatDays: [1, 3, 5] };
  const history = Object.fromEntries(
    Array.from({ length: 169 }, (_, i) => [
      shift(monday, -i),
      [{ ...scheduled, completed: true }],
    ]),
  );
  for (const weeks of [12, 24] as const) {
    const data = project(history, [scheduled], book, monday, weeks);
    expect(data.days).toHaveLength(weeks * 7);
    expect(data.days.at(-1)).toBe(shift(monday, -1));
    expect(data.rows[0].values.filter((x) => x === 1)).toHaveLength(weeks * 3);
    expect(data.rows[0].values).not.toContain(0);
  }
});
