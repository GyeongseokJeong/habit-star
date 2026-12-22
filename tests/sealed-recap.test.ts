import {
  syncReports,
  type ReportArgs,
  type ReportPage,
} from "../lib/habits/sealed-recap";
import { restoreGuestArchive } from "../lib/habits/sealed-recap";
import { it, expect } from "vitest";
import {
  readMemberArchive,
  sealGuest,
  type SealBatch,
} from "../lib/habits/sealed-recap";
import { entityKey, type Entity } from "../lib/habits/domain";
import type { State } from "../lib/habits/repository";
const d = "2026-12-31";
const h = {
  title: "이전 이름",
  icon: "💧",
  completed: true,
  position: 1,
  timeGroup: "morning",
  memo: "private",
};
function guest() {
  const state: State = {
    timezone: "Asia/Seoul",
    entities: {},
    outbox: [],
    conflicts: [],
    cursor: 0,
  };
  function add(kind: Entity["kind"], id: string, data: Entity["data"]) {
    const key = entityKey(kind, id, d);
    state.entities[key] = {
      kind,
      key,
      id,
      day: d,
      data,
      version: 1,
      deleted: false,
    };
  }
  add("days", d, { constellationOwner: "whale" });
  add("habit_entries", "h", { ...h });
  return state;
}
it("freezes guest month and year before the first late edit, without memos", () => {
  const state = guest();
  sealGuest(state, "2027-01-01");
  expect(state.recapV1?.reports).toEqual({});
  sealGuest(state, "2027-01-02");
  const snapshot = structuredClone(state.recapV1!);
  for (const period of ["2026-12", "2026"]) {
    expect(snapshot.reports[period]).toMatchObject({
      days: 1,
      total: 1,
      items: [
        { id: "whale", assetHash: expect.stringMatching(/^[0-9a-f]{64}$/) },
      ],
      rows: [{ title: h.title, icon: h.icon }],
    });
  }
  expect(JSON.stringify(snapshot)).not.toContain("private");
  state.entities[entityKey("days", d, d)].data.constellationOwner = "deer";
  Object.assign(state.entities[entityKey("habit_entries", "h", d)].data, {
    title: "late",
    icon: "🌙",
    completed: false,
  });
  sealGuest(state, "2027-02-02");
  expect(state.recapV1?.reports).toEqual(snapshot.reports);
});
const page: SealBatch = {
  owner: "a",
  version: 1,
  boundary: "2027-01-01",
  batch: [
    {
      period: "2026",
      zone: "Asia/Seoul",
      baseline: false,
      source: { months: ["2026-12"] },
    },
    {
      period: "2026-12",
      zone: "Asia/Seoul",
      baseline: false,
      source: {
        owned: [],
        days: [
          { date: d, data: { constellationOwner: "whale" }, entries: { h } },
        ],
      },
    },
  ],
};
it("publishes identical closed reports on two clean devices and never accepts another account", async () => {
  const a = await readMemberArchive("a", async () => page);
  const b = await readMemberArchive("a", async () => structuredClone(page));
  expect(a).toEqual(b);
  expect(b.reports["2026"].total).toBe(1);
  expect(b.reports["2026"].months?.[11].days).toBe(1);
  expect(b.reports["2026"].items[0].id).toBe("whale");
  await expect(readMemberArchive("b", async () => page)).rejects.toThrow(
    "recap_scope",
  );
  await expect(
    readMemberArchive("a", async () => ({ ...page, boundary: "2026-12-01" })),
  ).rejects.toThrow("recap_order");
  const other = await readMemberArchive(
    "b",
    async () => ({ ...page, owner: "b", batch: [] }),
    a,
  );
  expect(other.reports).toEqual({});
});
it("retains the same guest year and artwork through a backup, rejecting foreign image paths", () => {
  const state = guest();
  sealGuest(state, "2027-01-02");
  const backup = JSON.parse(JSON.stringify(state.recapV1));
  expect(restoreGuestArchive(backup)).toEqual(state.recapV1);
  backup.reports["2026-12"].items[0].art.homeSrc =
    "https://example.org/foreign.webp";
  expect(() => restoreGuestArchive(backup)).toThrow();
});
it("does not publish a year from an incomplete set of frozen months", async () => {
  await expect(
    readMemberArchive("a", async () => ({
      ...page,
      batch: page.batch.slice(0, 1),
    })),
  ).rejects.toThrow("recap_manifest");
});
it("reinstalls read stored final results without fetching the underlying input stream", async () => {
  const server: ReportPage = {
    owner: "a",
    boundary: page.boundary,
    batch: page.batch.map(({ period }) => ({ period, report: null })),
  };
  const rpc = async ({ p_write }: ReportArgs) => {
    for (const row of server.batch)
      if (p_write) row.report ??= p_write[row.period];
    return structuredClone(server);
  };
  const first = await syncReports("a", rpc, async () => page);
  expect(first.canonical).toBe(true);
  const second = await syncReports("a", rpc, async () => {
    throw Error("unexpected recomputation");
  });
  expect(second).toEqual(first);
  expect(second.reports["2026"].total).toBe(1);
  await expect(syncReports("b", rpc, async () => page)).rejects.toThrow(
    "recap_scope",
  );
});
it("accepts the stored winner after a race and rejects an external artwork URL", async () => {
  const a = await readMemberArchive("a", async () => page);
  const rpc = async ({ p_write }: { p_write?: unknown }) => ({
    owner: "a",
    boundary: page.boundary,
    batch: page.batch.map(({ period }) => ({
      period,
      report: p_write ? a.reports[period] : null,
    })),
  });
  a.reports["2026-12"].rows[0].title = "first winner";
  const result = await syncReports("a", rpc, async () => page);
  expect(result.reports["2026-12"].rows[0].title).toBe("first winner");
  a.reports["2026"].items[0].art.homeSrc = "https://example.org/foreign";
  await expect(syncReports("a", rpc, async () => page)).rejects.toThrow();
});
it("aggregates the stored monthly winner before proposing a missing annual report", async () => {
  const a = await readMemberArchive("a", async () => page);
  const month = structuredClone(a.reports["2026-12"]);
  month.total = 9;
  month.rows[0].count = 9;
  const server: ReportPage = {
    owner: "a",
    boundary: page.boundary,
    batch: [
      { period: "2026", report: null },
      { period: "2026-12", report: month },
    ],
  };
  const result = await syncReports(
    "a",
    async ({ p_write }) => {
      if (p_write) server.batch[0].report = p_write["2026"];
      return structuredClone(server);
    },
    async () => page,
    a,
  );
  expect(result.reports["2026"].total).toBe(9);
  expect(result.reports["2026"].months?.[11].total).toBe(9);
  expect(result.reports["2026"].rows[0].count).toBe(9);
});

const sealMeta = { zone: "Asia/Seoul", baseline: false };
function practice(date: string, completed = true, constellationOwner = "deer") {
  return {
    date,
    data: { constellationOwner },
    entries: { h: { ...h, completed } },
  };
}
function correctedMonth(initial: boolean, corrected: boolean): SealBatch {
  const date = "2026-11-30";
  const days = Array.from({ length: 6 }, (_, i) =>
    practice("2026-11-" + (25 + i), i < 5 || initial),
  );
  const growth = { owned: [], growthV2: { [date]: practice(date, corrected) } };
  return {
    ...page,
    batch: [
      {
        ...sealMeta,
        period: "2026",
        source: { ...growth, months: ["2026-11", "2026-12"] },
      },
      // Existing V1 month. This is deliberately NOT overwritten by V2.
      { ...sealMeta, period: "2026-11", source: { owned: [], days } },
      {
        ...sealMeta,
        period: "2026-12",
        source: { ...growth, days: [practice("2026-12-01")] },
      },
    ],
  };
}
it.each([
  [true, false, 6, 1, 1],
  [false, true, 5, 2, 13],
] as const)(
  "persists corrected growth %s → %s without revising November or its annual contribution",
  async (initial, corrected, points, stage, remaining) => {
    const input = correctedMonth(initial, corrected);
    const legacy = structuredClone(input);
    for (const seal of legacy.batch) delete seal.source.growthV2;
    const stale = await readMemberArchive("a", async () => legacy);
    const november = stale.reports["2026-11"];
    const server: ReportPage = {
      owner: "a",
      boundary: input.boundary,
      batch: input.batch.map(({ period }) => ({
        period,
        report: period === "2026-11" ? november : null,
      })),
    };
    const read = async ({ p_write }: ReportArgs, writer?: string) => {
      expect(writer).toBe(p_write ? "recap_reports_v2" : undefined);
      for (const row of server.batch)
        row.report ??= p_write?.[row.period] ?? null;
      return structuredClone(server);
    };
    const result = await syncReports("a", read, async () => input, stale);
    expect(result.reports["2026-11"]).toEqual(november);
    expect(result.reports["2026-12"].points).toBe(1);
    expect(result.reports["2026"].points).toBe(points + 1);
    for (const period of ["2026-12", "2026"]) {
      const item = result.reports[period].items[0];
      expect(item).toMatchObject({
        remaining,
        art: {
          stage,
          homeSrc: "/assets/home-constellation/stage-0" + stage + ".webp",
        },
      });
      expect(item.assetHash).not.toEqual(
        stale.reports[period].items[0].assetHash,
      );
    }
    expect(
      await syncReports("a", read, async () => {
        throw Error("unexpected input read");
      }),
    ).toEqual(result);
  },
);
it("closes inactive collections at year end and isolates independent cutoffs on a delayed read", async () => {
  const input = correctedMonth(true, false);
  input.boundary = "2027-02-01";
  input.batch[1].source.days!.push(practice("2026-11-24"));
  input.batch[2].source.days = [practice("2026-12-01", true, "whale")];
  input.batch.push({
    ...sealMeta,
    period: "2027-01",
    source: { owned: [], growthV2: {}, days: [practice("2027-01-01")] },
  });
  const { reports } = await readMemberArchive("a", async () => input);
  expect(reports["2026-11"].items[0].art.stage).toBe(2);
  expect(reports["2026"].items).toMatchObject([
    { id: "deer", points: 7, art: { stage: 1 }, remaining: 1 },
    { id: "whale", points: 1, remaining: 6 },
  ]);
  expect(reports["2027-01"].items[0]).toMatchObject({
    id: "deer",
    points: 3,
    remaining: 10,
  });
});
it("preserves the annual activity when December is empty and a closed day is removed", async () => {
  const input = correctedMonth(true, false);
  input.batch.pop();
  input.batch[0].source.months = ["2026-11"];
  input.batch[0].source.growthV2 = { "2026-11-30": null };
  const { reports } = await readMemberArchive("a", async () => input);
  expect(reports["2026"]).toMatchObject({
    total: 6,
    points: 6,
    items: [{ remaining: 2 }],
  });
  expect(reports["2026-11"].items[0].remaining).toBe(1);
});
it("includes weekly practices from a newly populated closed day only in later growth", async () => {
  const input = correctedMonth(false, false);
  const date = "2026-11-24";
  const habit = crypto.randomUUID(),
    def = crypto.randomUUID(),
    add = crypto.randomUUID();
  const fact = {
    habit,
    day: date,
    zone: "Asia/Seoul",
    at: date + "T08:00:00Z",
  };
  const weeklyV1 = {
    [def]: {
      ...fact,
      id: def,
      seq: 1,
      type: "define",
      rule: { mode: "goal", n: 3, once: true },
      settings: {
        id: habit,
        title: "운동",
        timeGroup: "day",
        icon: "⭐",
        alarmEnabled: false,
      },
    },
    [add]: {
      ...fact,
      id: add,
      seq: 2,
      type: "practice",
      add: true,
      remove: [],
    },
  };
  for (const i of [0, 2])
    input.batch[i].source.growthV2 = {
      [date]: { date, data: { weeklyV1 }, entries: {} },
    };
  const { reports } = await readMemberArchive("a", async () => input);
  expect(reports["2026-11"].points).toBe(5);
  expect(reports["2026-12"].items[0].art.stage).toBe(2);
  expect(reports["2026"]).toMatchObject({
    points: 6,
    total: 6,
    items: [{ art: { stage: 2 } }],
  });
});
it("rejects a correction targeting the current or a future month", async () => {
  const input = correctedMonth(true, false);
  input.batch[2].source.growthV2 = { "2026-12-01": null };
  await expect(readMemberArchive("a", async () => input)).rejects.toThrow(
    "recap_growth",
  );
});
it("preserves guest activity and closes growth even if no original days remain", () => {
  const state = guest();
  const oldDate = "2026-11-30";
  const original = practice(oldDate);
  const key = entityKey("days", oldDate, oldDate);
  const entry = entityKey("habit_entries", "h", oldDate);
  state.entities = {
    [key]: {
      ...state.entities[entityKey("days", d, d)],
      key,
      day: oldDate,
      id: oldDate,
      data: original.data,
    },
    [entry]: {
      ...state.entities[entityKey("habit_entries", "h", d)],
      key: entry,
      day: oldDate,
    },
  };
  sealGuest(state, "2026-12-02");
  state.entities = {};
  sealGuest(state, "2027-01-02");
  expect(state.recapV1!.reports["2026-11"].items[0].remaining).toBe(6);
  expect(state.recapV1!.reports["2026"]).toMatchObject({
    total: 1,
    items: [{ remaining: 7 }],
  });
});
