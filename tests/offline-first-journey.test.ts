import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { LocalRepository, MemberRepository } from "../lib/habits/repository";
import { type Entity, type Habit, type Operation, dateKey } from "../lib/habits/domain";
import { SyncEngine, type CloudTransport, type SyncResult } from "../lib/habits/sync";
import { syncStatus } from "../lib/habits/sync-status";
import { runOfflineMaintenance } from "../mobile/packaged-guest/offline-maintenance";
import { runColdWidgetPractice } from "../mobile/packaged-guest/widget-cold-practice";
import { ANDROID_AUTH_KEY, VERIFIED_USER_KEY } from "../lib/supabase/android-local-identity";

const zone = "Asia/Seoul", origin = "https://localhost";
const start = new Date("2026-11-01T07:30:00+09:00").getTime();
const date = (n: number) => new Date(start + n * 86400000);
const policy = { singlePullWhenIdle: true };

/** A narrow idempotent test transport, NOT a replacement for real SQL/RLS tests.
 * No merge algorithm here: the journey has no concurrent remote writer.
 * Check the real client preserves operation IDs, payloads and server versions.
 */
function testServer() {
  const rows = new Map<string, Entity>();
  const receipts = new Map<string, { request: Operation; result: SyncResult }>();
  const attempted: string[] = [];
  let revision = 0;
  const cloud: CloudTransport = {
    prepare: async () => zone,
    pull: async cursor => ({
      entities: [...rows.values()].filter(row => row.version > cursor),
      cursor: revision, conflicts: [],
    }),
    apply: async op => {
      attempted.push(op.id);
      const prior = receipts.get(op.id);
      if (prior) {
        expect(op).toEqual(prior.request);
        return structuredClone(prior.result);
      }
      for (const change of op.changes) {
        const previous = rows.get(change.key);
        expect(change.base?.version ?? 0).toBe(previous?.version ?? 0);
      }
      ++revision;
      const entities = op.changes.map(({ key, kind, id, day, data, deleted }) => ({
        key, kind, id, day, data: structuredClone(data), deleted, version: revision,
      }));
      for (const row of entities) rows.set(row.key, row);
      const result: SyncResult = { status: "applied", entities, revision };
      receipts.set(op.id, { request: structuredClone(op), result: structuredClone(result) });
      return result;
    },
  };
  return { rows, receipts, attempted, cloud, revision: () => revision };
}

describe("OF-07 long offline journey (real repositories and detached runtimes)", () => {
  beforeEach(() => {
    vi.stubGlobal("indexedDB", new IDBFactory());
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(date(0));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("preserves nine offline days, cold widget changes and 117+ operations through lost ACK, bounded batches and final pull recovery", async () => {
    const uid = crypto.randomUUID(), otherId = crypto.randomUUID();
    const values: Record<string, string> = {
      [ANDROID_AUTH_KEY]: JSON.stringify({
        user: { id: uid, email_confirmed_at: "2025-01-01" },
        expires_at: 1, access_token: "synthetic", refresh_token: "synthetic",
      }),
      [VERIFIED_USER_KEY]: uid,
    };
    const storage = { getItem: (key: string) => values[key] ?? null };
    const maintenance = () => runOfflineMaintenance({
      origin, deadline: Date.now() + 6500, storage, nativeAllowed: () => true, widgetAllowed: () => true,
      widgets: true, directPractice: true, reminders: true, exact: false,
    });
    const tap = (actionKey: string) => runColdWidgetPractice({
      origin, actionKey, deadline: Date.now() + 6500, storage, nativeAllowed: () => true,
    });
    const habits: Habit[] = Array.from({ length: 12 }, (_, i) => ({
      id: crypto.randomUUID(), title: "오프라인 습관 " + i, icon: "⭐", timeGroup: "morning",
      completed: false, rating: 0, memo: "", alarmEnabled: i === 0, ...(i === 0 ? { scheduledTime: "08:00" } : {}),
    }));
    const fetch = vi.fn(async () => { throw Error("network_unavailable"); });
    vi.stubGlobal("fetch", fetch);
    const server = testServer();
    let repo: MemberRepository | undefined = new MemberRepository(uid);
    let observer: MemberRepository | undefined;
    const other = new MemberRepository(otherId), guest = new LocalRepository("guest", () => [], { getItem: () => null });
    try {
      await guest.initialize();
      await guest.create({ ...habits[0], id: crypto.randomUUID(), title: "비회원 원본" });
      await other.initialize();
      const guestBefore = await guest.state(), otherBefore = await other.state();
      await repo.initialize();
      await new SyncEngine(repo, server.cloud, policy).run();
      await repo.ensureDay();
      for (const h of habits) await repo.create(h);
      await repo.update(habits[0].id, { completed: true, rating: 4, memo: "첫날의 원본" });
      await new SyncEngine(repo, server.cloud, policy).run();
      const day0 = dateKey(date(0), zone);
      const baseline = await repo.load();
      expect(baseline.state.outbox).toEqual([]);
      const initialRevision = server.revision(), initialReceipts = server.receipts.size;
      const expectedDays = [day0];
      let staleKey: string | undefined;
      for (let n = 1; n <= 9; n++) {
        // Each simulated day starts with no living foreground repository.
        repo.close(); repo = undefined;
        vi.setSystemTime(date(n));
        const day = dateKey(date(n), zone);
        expectedDays.push(day);
        const plan = await maintenance();
        if (plan.status !== "ready" || !plan.summary || !plan.reminders) throw Error("maintenance did not publish");
        expect(plan.backupPending).toBe(true);
        expect(plan.reminders.day).toBe(day);
        expect(plan.summary.rows).toHaveLength(12);
        expect(plan.summary.rows.every(row => !row.completed)).toBe(true);
        expect(plan.reminders.notifications.some(item => item.extra.day === day)).toBe(true);
        if (staleKey) expect((await tap(staleKey)).status).not.toBe("saved");
        const key = plan.summary.rows.find(row => row.title === habits[0].title)?.actionKey;
        if (!key) throw Error("missing cold widget handle");
        const saved = await tap(key);
        expect(saved.status).toBe("saved");
        expect(saved.backupPending).toBe(true);
        expect(saved.summary?.rows.find(row => row.title === habits[0].title)?.completed).toBe(true);
        expect((await tap(key)).status).not.toBe("saved");
        staleKey = saved.summary?.rows.find(row => row.title === habits[0].title)?.actionKey;
        expect(staleKey).toBeTruthy();
        // Re-open the same durable scope; app edits share the widget outbox.
        repo = new MemberRepository(uid, true);
        const local = await repo.load();
        expect(local.habits.find(h => h.id === habits[0].id)).toMatchObject({ completed: true, rating: 5 });
        for (let i = 1; i < habits.length; i++)
          await repo.update(habits[i].id, { completed: true, rating: i % 5 + 1, memo: "오프라인 " + n + "/" + i });
        const savedDay = await repo.load();
        expect(savedDay.state.outbox).toHaveLength(n * 13);
        expect(savedDay.habits.every(h => h.completed)).toBe(true);
        // Repeating maintenance cannot duplicate the day or the operations.
        const refreshed = await maintenance();
        expect(refreshed.status).toBe("ready");
        expect(await repo.state()).toEqual(savedDay.state);
      }
      const queued = await repo.load(), ids = queued.state.outbox.map(op => op.id);
      expect(ids).toHaveLength(117);
      expect(new Set(ids).size).toBe(ids.length);
      expect(server.revision()).toBe(initialRevision);
      expect(server.receipts.size).toBe(initialReceipts);
      expect(fetch).not.toHaveBeenCalled();
      expect(queued.history[day0]).toEqual(baseline.history[day0]);
      expect(Object.keys(queued.history).sort()).toEqual(expectedDays);
      expect(syncStatus(true, queued.state)).not.toBe("클라우드 동기화 완료");

      // Commit at server, lose response before client ACK; keep all original IDs.
      const lost: CloudTransport = {
        ...server.cloud,
        apply: async op => { await server.cloud.apply(op); throw Error("network_unavailable"); },
      };
      await expect(new SyncEngine(repo, lost, policy).run()).rejects.toThrow("network_unavailable");
      expect((await repo.state()).outbox.map(op => op.id)).toEqual(ids);
      const committedOnce = server.receipts.get(ids[0]);
      expect(committedOnce).toBeDefined();
      repo.close(); repo = new MemberRepository(uid, true);
      await new SyncEngine(repo, server.cloud, policy).run();
      const partial = await repo.state();
      expect(partial.outbox.map(op => op.id)).toEqual(ids.slice(100));
      expect(partial.sync?.phase).toBe("waiting");
      expect(server.receipts.get(ids[0])).toEqual(committedOnce);
      expect(syncStatus(true, partial)).not.toBe("클라우드 동기화 완료");

      // ACK the remaining 17; lose only the post-ACK pull. Do not replay ACKs.
      let pulls = 0;
      const lostFinal: CloudTransport = {
        ...server.cloud,
        pull: async cursor => {
          if (++pulls === 2) throw Error("network_unavailable");
          return server.cloud.pull(cursor);
        },
      };
      await expect(new SyncEngine(repo, lostFinal, policy).run()).rejects.toThrow("network_unavailable");
      const unsettled = await repo.state();
      expect(unsettled.outbox).toEqual([]);
      expect(unsettled.sync?.finalPullPending).toBe(true);
      expect(syncStatus(true, unsettled)).not.toBe("클라우드 동기화 완료");
      const sent = server.attempted.length;
      repo.close(); repo = new MemberRepository(uid, true);
      await new SyncEngine(repo, server.cloud, policy).run();
      const synced = await repo.load();
      expect(server.attempted.length).toBe(sent);
      expect(server.receipts.size).toBe(initialReceipts + ids.length);
      expect(server.attempted.slice(initialReceipts)).toEqual([ids[0], ...ids]);
      expect(syncStatus(true, synced.state)).toBe("클라우드 동기화 완료");
      expect(synced.history).toEqual(queued.history);
      expect(synced.state.entities).toEqual(Object.fromEntries(server.rows));
      expect(await guest.state()).toEqual(guestBefore);
      expect(await other.state()).toEqual(otherBefore);
      expect(values[VERIFIED_USER_KEY]).toBe(uid);

      // A genuinely independent IndexedDB instance, same account: full pull.
      repo.close(); repo = undefined;
      vi.stubGlobal("indexedDB", new IDBFactory());
      observer = new MemberRepository(uid);
      await observer.initialize();
      await new SyncEngine(observer, server.cloud, policy).run();
      const restored = await observer.load();
      expect(restored.history).toEqual(synced.history);
      expect(restored.state.entities).toEqual(synced.state.entities);
      expect(restored.state.outbox).toEqual([]);
      expect(syncStatus(true, restored.state)).toBe("클라우드 동기화 완료");
    } finally {
      repo?.close(); observer?.close(); guest.close(); other.close();
    }
  }, 30000);
  it("opens a guest after nine days without any maintenance without inventing missed-day records", async () => {
    const storage = { getItem: () => null };
    const fetch = vi.fn(async () => { throw Error("network_unavailable"); });
    vi.stubGlobal("fetch", fetch);
    const h: Habit = {
      id: crypto.randomUUID(), title: "비회원 원본", icon: "📚", timeGroup: "morning",
      completed: false, rating: 0, memo: "", alarmEnabled: true, scheduledTime: "08:00",
    };
    const seed = () => runOfflineMaintenance({
      origin, deadline: Date.now() + 6500, storage, nativeAllowed: () => true,
      widgetAllowed: () => true, widgets: true, directPractice: true, reminders: true, exact: false,
    });
    const tap = (actionKey: string) => runColdWidgetPractice({
      origin, actionKey, deadline: Date.now() + 6500, storage, nativeAllowed: () => true,
    });
    let repo: LocalRepository | undefined = new LocalRepository("guest", () => [], storage);
    try {
      await repo.initialize();
      await repo.create(h);
      await repo.update(h.id, { completed: true, rating: 3, memo: "지난 기록" });
      const before = await repo.load(), previous = await seed();
      if (previous.status !== "ready" || !previous.summary?.rows[0].actionKey) throw Error("missing guest widget handle");
      const oldKey = previous.summary.rows[0].actionKey;
      repo.close(); repo = undefined;
      vi.setSystemTime(date(9));
      const next = await seed();
      if (next.status !== "ready" || !next.summary?.rows[0].actionKey || !next.reminders) throw Error("missing new-day guest projection");
      expect(next.backupPending).toBeUndefined();
      expect(next.reminders.day).toBe(dateKey(date(9)));
      expect(next.summary.rows[0]).toMatchObject({ title: h.title, completed: false });
      expect((await tap(oldKey)).status).not.toBe("saved");
      expect((await tap(next.summary.rows[0].actionKey)).status).toBe("saved");
      repo = new LocalRepository("guest", () => [], storage, Intl.DateTimeFormat().resolvedOptions().timeZone, true);
      const reopened = await repo.load();
      expect(reopened.history[before.day]).toEqual(before.history[before.day]);
      expect(Object.keys(reopened.history).sort()).toEqual([before.day, reopened.day].sort());
      expect(reopened.habits[0]).toMatchObject({ completed: true, rating: 5, memo: "" });
      expect(reopened.state.outbox).toEqual([]);
      expect(fetch).not.toHaveBeenCalled();
    } finally { repo?.close(); }
  });
});
