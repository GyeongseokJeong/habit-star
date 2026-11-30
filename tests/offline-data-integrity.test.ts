import { describe, expect, it } from "vitest";
import { LocalRepository, MemberRepository } from "../lib/habits/repository";
import { SyncEngine } from "../lib/habits/sync";
import { type Habit, type Operation, entityKey } from "../lib/habits/domain";

const habit = (): Habit => ({ id: crypto.randomUUID(), title: "보존할 습관", icon: "⭐",
  timeGroup: "day", completed: false, rating: 0, memo: "", alarmEnabled: false });
const storage = { getItem: () => null };
async function member() {
  const r = new MemberRepository(crypto.randomUUID());
  await r.initialize();
  return r;
}

describe("OF-06 backup and scope integrity", () => {
  it("rejects a restore if an otherwise empty member has a resumable journal, conflict or final pull", async () => {
    const r = await member();
    try {
      const backup = await r.exportBackup();
      const h = habit();
      const operation: Operation = { id: crypto.randomUUID(), changes: [{
        key: entityKey("habits", h.id), kind: "habits", id: h.id, day: "", base: null,
        data: { ...h, position: 0 }, deleted: false,
      }] };
      for (const setPending of [
        (s: Awaited<ReturnType<typeof r.state>>) => { s.importJournal = { id: crypto.randomUUID(), hash: "pending", items: [], phase: "staging" }; },
        (s: Awaited<ReturnType<typeof r.state>>) => { s.conflicts = [{ id: crypto.randomUUID(), operation, remote: [], resolved: false }]; },
        (s: Awaited<ReturnType<typeof r.state>>) => { s.sync = { phase: "waiting", finalPullPending: true }; },
      ]) {
        await r.mutate(s => { delete s.importJournal; s.conflicts = []; delete s.sync; setPending(s); });
        const before = await r.state();
        await expect(r.restoreBackup(backup)).rejects.toThrow();
        expect(await r.state()).toEqual(before);
      }
    } finally { r.close(); }
  });
  it("cannot replace a frozen guest import source or a confirmed demo record", async () => {
    const r = new LocalRepository("guest:" + crypto.randomUUID(), () => [habit()], storage);
    await r.initialize();
    try {
      const file = await r.exportBackup();
      await r.mutate(s => { s.importLock = { owner: "other-tab", until: Date.now() + 60_000 }; });
      const frozen = await r.state();
      await expect(r.restoreBackup(file)).rejects.toThrow();
      expect(await r.state()).toEqual(frozen);
      await r.mutate(s => { delete s.importLock; s.demoConfirmedDailyEntryKeys = ["older-confirmed-example"]; });
      const confirmed = await r.state();
      await expect(r.restoreBackup(file)).rejects.toThrow();
      expect(await r.state()).toEqual(confirmed);
    } finally { r.close(); }
  });
  it("validates account identity at the restore transaction, not just when the file was chosen", async () => {
    const r = await member();
    try {
      const file = await r.exportBackup();
      const before = await r.state();
      // Hold another IDB write transaction in the queue. Change the scope
      // decision before the pending restore callback can write.
      let active = true;
      let entered = false;
      const restore = r.restoreBackup(file, () => { entered = true; return active; });
      active = false;
      await expect(restore).rejects.toThrow("계정");
      expect(entered).toBe(true);
      expect(await r.state()).toEqual(before);
    } finally { r.close(); }
  });
  it("does not restore while the same member's sync/import lock is held", async () => {
    const r = await member();
    const original = Object.getOwnPropertyDescriptor(navigator, "locks");
    try {
      const file = await r.exportBackup(), before = await r.state();
      Object.defineProperty(navigator, "locks", { configurable: true, value: {
        request: (name: string, options: LockOptions, callback: (lock: null) => Promise<void>) => {
          expect(name).toBe("sync:" + r.scope);
          expect(options.ifAvailable).toBe(true);
          return callback(null);
        },
      }});
      await expect(r.restoreBackup(file)).rejects.toThrow("동기화 또는 기록 이전");
      expect(await r.state()).toEqual(before);
      Object.defineProperty(navigator, "locks", {configurable: true, value: undefined});
      await r.mutate(s => { s.sync = {phase: "syncing"}; });
      const syncing = await r.state();
      await expect(r.restoreBackup(file)).rejects.toThrow("동기화 상태");
      expect(await r.state()).toEqual(syncing);
    } finally {
      if (original) Object.defineProperty(navigator, "locks", original);
      else Reflect.deleteProperty(navigator, "locks");
      r.close();
    }
  });
  it("rejects corrupt queue identity and duplicate changes before modifying the destination", async () => {
    const r = await member();
    try {
      const before = await r.state(), file = JSON.parse(await r.exportBackup());
      const h = habit();
      const change = { key: entityKey("habits", h.id), id: h.id, day: "", kind: "habits", base: null,
        data: { title: h.title, icon: h.icon, timeGroup: h.timeGroup, alarmEnabled: false, scheduledTime: null, position: 0 }, deleted: false };
      for (const outbox of [
        [{ id: "not-a-uuid", changes: [change] }],
        [{ id: crypto.randomUUID(), changes: [change, change] }],
        [1, 2].map(() => ({ id: h.id, changes: [change] })),
      ]) {
        file.state.outbox = outbox;
        await expect(r.restoreBackup(JSON.stringify(file))).rejects.toThrow();
        expect(await r.state()).toEqual(before);
      }
    } finally { r.close(); }
  });
  it("restores the same member's immutable queue and requires a fresh full pull, not an old receipt", async () => {
    const source = await member(), other = await member();
    try {
      await source.mutate(s => { s.hydrated = true; });
      const h = habit();
      await source.create(h);
      await source.update(h.id, { completed: true, rating: 4, memo: "오프라인 기록" });
      const saved = await source.state(), file = await source.exportBackup();
      await expect(other.restoreBackup(file)).rejects.toThrow("같은 계정");
      await LocalRepository.purgeScope(source.scope);
      await source.initialize();
      await source.restoreBackup(file);
      const restored = await source.state();
      expect(restored.outbox).toEqual(saved.outbox);
      expect(restored.entities).toEqual(saved.entities);
      expect(restored.sync).toEqual({ phase: "waiting" });
      expect(restored.cursor).toBe(0);
      const pulls: number[] = [], sent: string[] = [];
      await new SyncEngine(source, {
        pull: async cursor => { pulls.push(cursor); return { entities: [], cursor: 0, conflicts: [] }; },
        apply: async op => {
          sent.push(op.id);
          return { status: "applied", entities: op.changes.map(c => ({ ...c, version: 1 })), revision: 1 };
        },
      }).run();
      expect(pulls[0]).toBe(-1);
      expect(sent).toEqual(saved.outbox.map(op => op.id));
      expect((await source.state()).outbox).toEqual([]);
      expect((await source.load()).habits.find(x => x.id === h.id)?.memo).toBe("오프라인 기록");
    } finally { source.close(); other.close(); }
  });
  it("keeps guest legacy originals out of member backup files", async () => {
    const original = JSON.stringify([habit()]);
    const guest = new LocalRepository("guest:" + crypto.randomUUID(), () => [], {
      getItem: key => key === "byeolharu_v1_habits" ? original : null,
    });
    const r = await member();
    try {
      await guest.initialize();
      const guestFile = JSON.parse(await guest.exportBackup());
      const memberFile = JSON.parse(await r.exportBackup());
      expect(guestFile.legacy.some((b: {raw: Record<string, string>}) => b.raw.byeolharu_v1_habits === original)).toBe(true);
      expect(memberFile.legacy).toEqual([]);
      expect(JSON.stringify(memberFile)).not.toContain("보존할 습관");
      expect(await guest.state()).toEqual(guestFile.state);
    } finally { guest.close(); r.close(); }
  });
  it("preserves a restored guest record against another restore and rejects malformed metadata", async () => {
    const guest = new LocalRepository("guest:" + crypto.randomUUID(), () => [habit()], storage);
    await guest.initialize();
    try {
      const before = await guest.state(), file = JSON.parse(await guest.exportBackup());
      for (const patch of [{cursor: -1}, {localRevision: -1}, {migration: {backup: {raw: {}}}}, {importJournal: {id: "bad", items: []}}]) {
        await expect(guest.restoreBackup(JSON.stringify({...file, state: {...file.state, ...patch}}))).rejects.toThrow();
        expect(await guest.state()).toEqual(before);
      }
      await guest.restoreBackup(JSON.stringify(file));
      const saved = await guest.state();
      expect(saved.hasUserEdits).toBe(true);
      expect(saved.entities).toEqual(before.entities);
      await expect(guest.restoreBackup(JSON.stringify(file))).rejects.toThrow("덮어쓰지");
      expect(await guest.state()).toEqual(saved);
    } finally { guest.close(); }
  });
  it("purges only the confirmed deleted member, including pending writes, not guest or another member", async () => {
    const guest = new LocalRepository("guest:" + crypto.randomUUID(), () => [habit()], storage);
    const r = await member(), other = await member();
    await guest.initialize();
    try {
      await r.mutate(s => { s.hydrated = true; });
      await r.create(habit());
      const guestBefore = await guest.state(), otherBefore = await other.state();
      expect((await r.state()).outbox.length).toBeGreaterThan(0);
      await LocalRepository.purgeScope(r.scope);
      await expect(r.state()).rejects.toThrow("storage_unavailable");
      expect(await other.state()).toEqual(otherBefore);
      expect(await guest.state()).toEqual(guestBefore);
    } finally { guest.close(); r.close(); other.close(); }
  });
  it("only purges the backed-up unchanged scope; retains late tab/widget writes", async () => {
    const r = await member(), other = await member();
    try {
      await r.mutate(s => { s.hydrated = true; });
      const h = habit();
      const approved = await r.state();
      await r.create(h);
      const late = await r.state(), otherBefore = await other.state();
      expect(await LocalRepository.purgeScopeIfUnchanged(r.scope, approved)).toBe(false);
      expect(await r.state()).toEqual(late);
      expect(await other.state()).toEqual(otherBefore);
      expect(await LocalRepository.purgeScopeIfUnchanged(r.scope, late, () => false)).toBe(false);
      expect(await r.state()).toEqual(late);
      expect(await LocalRepository.purgeScopeIfUnchanged(r.scope, late)).toBe(true);
      await expect(r.state()).rejects.toThrow("storage_unavailable");
      expect(await other.state()).toEqual(otherBefore);
    } finally { r.close(); other.close(); }
  });
});
