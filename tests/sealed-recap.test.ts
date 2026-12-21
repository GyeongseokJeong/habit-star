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
