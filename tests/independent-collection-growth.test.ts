import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LocalRepository, type Snapshot } from "../lib/habits/repository";
import { entityKey, entry, type Habit, type Entity } from "../lib/habits/domain";
import { calculateConstellationGrowth, earnedStageFromCompletion } from "../lib/constellation/growth";
import { allocateCollectionGrowth, needsFirstCollectionChoice, storedCollectionPeak } from "../lib/constellation/collection-growth";
import { parseRestorableState } from "../lib/habits/restore-backup";
import { overlay } from "../lib/habits/sync";

beforeEach(() => vi.setSystemTime(new Date("2026-12-08T12:00:00Z")));
afterEach(() => vi.useRealTimers());

const habit = (): Habit => ({ id: crypto.randomUUID(), title: "내 실천", icon: "✦",
  timeGroup: "day", alarmEnabled: false, completed: false, rating: 0, memo: "" });
const growth = (snapshot: Snapshot) => allocateCollectionGrowth(snapshot, calculateConstellationGrowth(snapshot));
const guest = () => new LocalRepository("guest:collection:" + crypto.randomUUID(), () => [], { getItem: () => null }, "UTC");

async function addLegacyPoints(r: LocalRepository, points: number) {
  await r.mutate(s => {
    for (let index = 0; index < points; index++) {
      const day = new Date(Date.UTC(2026, 11, 7 - index)).toISOString().slice(0, 10);
      const dayKey = entityKey("days", day, day);
      s.entities[dayKey] = { key: dayKey, kind: "days", id: day, day, data: { timezone: "UTC" }, version: 1, deleted: false };
      const h = habit(), key = entityKey("habit_entries", h.id, day);
      s.entities[key] = { key, kind: "habit_entries", id: h.id, day, data: entry({ ...h, completed: true }, 0), version: 1, deleted: false };
    }
  });
}

it("a genuine first guest chooses explicitly, while old/restore/member scopes do not repeat onboarding", async () => {
  const r = guest(), other = guest();
  try {
    await r.initialize(); await other.initialize();
    expect(needsFirstCollectionChoice(await r.load(), false)).toBe(true);
    expect(needsFirstCollectionChoice(await r.load(), true)).toBe(false);
    await r.chooseCollection("whale");
    const after = await r.load();
    expect(growth(after)).toMatchObject({ selectedId: "whale", totalPoints: 0 });
    expect(needsFirstCollectionChoice(after, false)).toBe(false);
    expect(growth(await other.load()).selectedId).toBe("deer");
    const backup = parseRestorableState(await r.exportBackup(), r.scope);
    expect(growth({ ...after, state: backup }).selectedId).toBe("whale");
    await other.mutate(s => { delete s.constellationFirstChoicePending; });
    expect(needsFirstCollectionChoice(await other.load(), false)).toBe(false);
    await expect(r.chooseCollection("unreleased")).rejects.toThrow("invalid_collection");
  } finally { r.close(); other.close(); }
});

it("keeps 75 historical points with deer and starts both untouched collections at zero", async () => {
  const r = guest();
  try {
    await r.initialize(); await addLegacyPoints(r, 75);
    expect(needsFirstCollectionChoice(await r.load(), false)).toBe(false);
    const before = await r.state();
    await r.chooseCollection("whale");
    expect(growth(await r.load())).toMatchObject({ selectedId: "whale", totalPoints: 75, pointsByCollection: { deer: 75 } });
    await r.chooseCollection("worldtree");
    expect(growth(await r.load())).toMatchObject({ selectedId: "worldtree", totalPoints: 75, pointsByCollection: { deer: 75 } });
    await r.chooseCollection("deer");
    expect(growth(await r.load()).pointsByCollection.deer).toBe(75);
    const records = (entities: Record<string, Entity>) => Object.values(entities).filter(e => e.kind !== "days");
    expect(records((await r.state()).entities)).toEqual(records(before.entities));
  } finally { r.close(); }
});

it("locks the first practice, including undo/recompletion and multiple switches, then advances at 05:00", async () => {
  const r = new LocalRepository("member:" + crypto.randomUUID(), undefined, undefined, "UTC");
  try {
    await r.initialize(); await r.mutate(s => { s.hydrated = true; });
    vi.setSystemTime(new Date("2026-12-09T04:59:00Z"));
    await r.ensureDay();
    const a = habit();
    await r.create(a);
    await r.chooseCollection("whale");
    await r.update(a.id, { completed: true });
    expect(growth(await r.load())).toMatchObject({ selectedId: "whale", todayOwner: "whale", pointsByCollection: { whale: 3 } });
    await r.update(a.id, { completed: false });
    await r.chooseCollection("worldtree");
    await r.chooseCollection("deer");
    expect(growth(await r.load())).toMatchObject({ selectedId: "deer", todayOwner: "whale", totalPoints: 0 });
    const before = await r.load();
    expect(earnedStageFromCompletion(before, before.habits, { ...before.habits[0], completed: true })).toBeNull();
    await r.update(a.id, { completed: true });
    expect(growth(await r.load())).toMatchObject({ selectedId: "deer", todayOwner: "whale", pointsByCollection: { whale: 3 }, totalPoints: 3 });
    vi.setSystemTime(new Date("2026-12-09T05:00:00Z"));
    await r.ensureDay();
    await r.update(a.id, { completed: true });
    expect(growth(await r.load())).toMatchObject({ selectedId: "deer", todayOwner: "deer", pointsByCollection: { whale: 3, deer: 3 }, totalPoints: 6 });
    await expect(r.chooseCollection("worldtree", () => false)).rejects.toThrow("account_changed");
    expect(growth(await r.load()).selectedId).toBe("deer");
  } finally { r.close(); }
});

it("keeps a reached 600-point milestone even if the current record is cancelled", async () => {
  const r = guest();
  try {
    await r.initialize(); await addLegacyPoints(r, 597);
    const a = habit(); await r.create(a);
    await r.update(a.id, { completed: true });
    let snapshot = await r.load();
    expect(growth(snapshot).totalPoints).toBe(600);
    expect(storedCollectionPeak(snapshot.state)).toBe(600);
    await r.update(a.id, { completed: false });
    snapshot = await r.load();
    expect(growth(snapshot).totalPoints).toBe(597);
    expect(storedCollectionPeak(snapshot.state)).toBe(600);
  } finally { r.close(); }
});

it("a remote committed day owner wins over stale offline metadata without moving the day's total twice", async () => {
  const r = new LocalRepository("member:" + crypto.randomUUID(), undefined, undefined, "UTC");
  try {
    await r.initialize(); await r.mutate(s => { s.hydrated = true; }); await r.ensureDay();
    const a = habit(); await r.create(a); await r.chooseCollection("whale"); await r.update(a.id, { completed: true });
    const snapshot = await r.load();
    const row = snapshot.state.entities[entityKey("days", snapshot.day, snapshot.day)];
    const remote = { ...row, version: 99, data: { timezone: "UTC", constellationSelection: "deer", constellationOwner: "deer", constellationPeak: 600 } };
    overlay(snapshot.state, [remote]);
    expect(growth(snapshot)).toMatchObject({ todayOwner: "deer", totalPoints: 3, pointsByCollection: { deer: 3 } });
    expect(storedCollectionPeak(snapshot.state)).toBe(600);
  } finally { r.close(); }
});
