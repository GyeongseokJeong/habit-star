import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { LocalRepository } from "../lib/habits/repository";
import { entityKey } from "../lib/habits/domain";
import { storedCollectionPeak, COLLECTION_OWNED } from "../lib/constellation/collection-attribution";
import { collectionChoiceStatus } from "../lib/constellation/collection-choice-policy";
import { parseRestorableState } from "../lib/habits/restore-backup";
import { SyncEngine, type CloudTransport } from "../lib/habits/sync";

const ids = ["fixture-a", "fixture-b", "fixture-c"];
const guest = () => new LocalRepository("guest:ownership:" + crypto.randomUUID(), () => [], { getItem: () => null }, "UTC");
const member = () => new LocalRepository("member:" + crypto.randomUUID(), undefined, undefined, "UTC");
beforeEach(() => vi.setSystemTime(new Date("2026-12-08T12:00:00Z")));
afterEach(() => vi.useRealTimers());

async function peak(repo: LocalRepository, points: number) {
  await repo.mutate(s => {
    const day = "2026-12-08", key = entityKey("days", day, day);
    s.entities[key] = { key, id: day, day, kind: "days", deleted: false, version: 1,
      data: { timezone: "UTC", constellationPeak: points } };
  });
}

it("does not spend a choice without a release, nor when the scope changed", async () => {
  const r = guest();
  try {
    await r.initialize(); await peak(r, 600);
    expect(await r.claimGuestCollection(ids[0])).toBe("not-released");
    await expect(r.claimGuestCollection(ids[0], () => false, undefined, ids)).rejects.toThrow("account_changed");
    expect((await r.state()).collectionOwnedIds).toBeUndefined();
    expect(storedCollectionPeak(await r.state())).toBe(600);
    await expect(r.chooseCollection(ids[0])).rejects.toThrow("invalid_collection");
  } finally { r.close(); }
});

it("serializes concurrent guest claims, allows extra choices at 800 and retains rights, peak and import proof", async () => {
  const r = guest();
  const otherT = new LocalRepository(r.scope, () => [], { getItem: () => null }, "UTC");
  const different = guest();
  try {
    await r.initialize(); await different.initialize(); await peak(r, 600);
    const outcomes = await Promise.all([
      r.claimGuestCollection(ids[0], undefined, undefined, ids),
      otherT.claimGuestCollection(ids[1], undefined, undefined, ids),
    ]);
    expect(outcomes.sort()).toEqual(["claimed", "no-choice"]);
    let s = await r.state();
    const first = s.collectionOwnedIds![0];
    expect(s.collectionOwnedIds).toHaveLength(1);
    expect(await r.claimGuestCollection(first, undefined, undefined, ids)).toBe("already-owned");
    expect((await r.load()).state.entities[entityKey("days", "2026-12-08", "2026-12-08")].data[COLLECTION_OWNED]).toEqual([first]);
    // Increase milestone with normal observation semantics (do not overwrite proof).
    await r.mutate(state => { state.entities[entityKey("days", "2026-12-08", "2026-12-08")].data.constellationPeak = 800; });
    expect(await r.claimGuestCollection(ids[2], undefined, undefined, ids)).toBe("claimed");
    expect(await r.claimGuestCollection(ids.find(x => x !== first && x !== ids[2])!, undefined, undefined, ids)).toBe("no-choice");
    s = await r.state();
    expect(collectionChoiceStatus({ highestCommittedPoints: storedCollectionPeak(s), ownedEarnedIds: s.collectionOwnedIds! }).availableChoices).toBe(0);
    const backup = parseRestorableState(await r.exportBackup(), r.scope);
    expect(backup.collectionOwnedIds).toEqual(s.collectionOwnedIds);
    expect(backup.entities[entityKey("days", "2026-12-08", "2026-12-08")].data[COLLECTION_OWNED]).toEqual(s.collectionOwnedIds);
    expect((await different.state()).collectionOwnedIds).toBeUndefined();
    expect((await r.load()).state.outbox).toEqual([]);
  } finally { r.close(); otherT.close(); different.close(); }
});

it("starts the acquired collection at zero without moving earlier practice; selection is separate", async () => {
  const r = guest();
  try {
    await r.initialize(); await peak(r, 600);
    await r.chooseCollection("whale");
    const before = await r.state();
    expect(await r.claimGuestCollection(ids[0], undefined, undefined, ids)).toBe("claimed");
    const row = (await r.state()).entities[entityKey("days", "2026-12-08", "2026-12-08")];
    expect(row.data.constellationSelection).toBe("whale");
    expect(storedCollectionPeak(await r.state())).toBe(storedCollectionPeak(before));
    await r.chooseCollection(ids[0]);
    expect((await r.state()).entities[row.key].data.constellationSelection).toBe(ids[0]);
  } finally { r.close(); }
});

it("only accepts hydrated member server ownership, unions stale pulls and drops untrusted backup authorization", async () => {
  const r = member(), other = member();
  try {
    await r.initialize(); await other.initialize();
    await expect(r.acceptMemberCollectionOwnership(ids)).rejects.toThrow("account_changed");
    await expect(r.claimGuestCollection(ids[0], undefined, undefined, ids)).rejects.toThrow("member_collection_requires_server");
    await r.mutate(s => { s.hydrated = true; });
    await r.acceptMemberCollectionOwnership([ids[0]]);
    await r.acceptMemberCollectionOwnership([ids[1]]);
    await expect(r.acceptMemberCollectionOwnership(["deer"])).rejects.toThrow("invalid_collection_ownership");
    await expect(r.acceptMemberCollectionOwnership(ids, () => false)).rejects.toThrow("account_changed");
    const cloud: CloudTransport = { async apply() { throw Error("unexpected apply"); },
      async pull() { return { entities: [], conflicts: [], cursor: 3, collectionOwnedIds: [ids[0]] }; } };
    await new SyncEngine(r, cloud).run();
    expect((await r.state()).collectionOwnedIds).toEqual(ids.slice(0, 2));
    expect((await other.state()).collectionOwnedIds).toBeUndefined();
    expect(parseRestorableState(await r.exportBackup(), r.scope).collectionOwnedIds).toBeUndefined();
  } finally { r.close(); other.close(); }
});

it("rebuilds member ownership from the server after restore without freeing a retired choice", async () => {
  const r = member();
  try {
    await r.initialize();
    await peak(r, 600);
    await r.mutate(s => { s.hydrated = true; });
    await r.acceptMemberCollectionOwnership(["retired"]);
    const backup = await r.exportBackup();
    // Discard only the randomly scoped in-memory test fixture.
    await r.clear();
    await r.initialize();
    await r.restoreBackup(backup);
    expect((await r.state()).collectionOwnedIds).toBeUndefined();
    const cloud: CloudTransport = {
      async apply() { throw Error("unexpected write"); },
      async pull() { return { entities: [], cursor: 9, conflicts: [], collectionOwnedIds: ["retired"] }; },
    };
    await new SyncEngine(r, cloud).run();
    const after = await r.state();
    expect(after.collectionOwnedIds).toEqual(["retired"]);
    expect(collectionChoiceStatus({
      highestCommittedPoints: storedCollectionPeak(after),
      ownedEarnedIds: after.collectionOwnedIds!,
    })).toMatchObject({ usedChoices: 1, availableChoices: 0, nextChoiceAt: 800 });
  } finally { r.close(); }
});
