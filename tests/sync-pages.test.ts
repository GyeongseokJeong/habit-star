import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LocalRepository } from "../lib/habits/repository";
import { SupabaseTransport, SyncEngine } from "../lib/habits/sync";
import { wantsBackgroundBackup } from "../lib/habits/sync-queue";

const uid = crypto.randomUUID();
const snapshot = crypto.randomUUID();
const row = (id: string) => ({
  key: "habits:" + id,
  id,
  day: "",
  kind: "habits" as const,
  version: 7,
  deleted: false,
  data: { title: id },
});
const first = {
  entities: [row("a")],
  cursor: 7,
  conflicts: [],
  snapshot,
  next_offset: 1,
};
const last = { ...first, entities: [row("b")], next_offset: null };
const ok = (data: unknown) => ({ data, error: null, status: 200 });
function makeTransport(...queue: unknown[]) {
  const auth = {
    getSession: async () => ({
      data: { session: { access_token: "fixture" } },
    }),
    getUser: vi
      .fn()
      .mockResolvedValue({
        data: { user: { id: uid, email_confirmed_at: "yes" } },
      }),
  };
  const rpc = vi.fn((_name: string, _args: unknown) => ({
    setHeader: async () => {
      if (!queue.length) throw Error("unexpected_request");
      return queue.shift();
    },
  }));
  const cloud = new SupabaseTransport(
    { auth, rpc } as unknown as SupabaseClient,
    uid,
  );
  return { cloud, auth, rpc };
}

it.each([
  ["rollback", [{ ...first, cursor: 4 }]],
  ["missing snapshot", [{ ...first, snapshot: null }]],
  ["skipped row", [{ ...first, next_offset: 2 }]],
  ["repeated offset", [first, first]],
  ["switched snapshot", [first, { ...last, snapshot: crypto.randomUUID() }]],
  ["different revision", [first, { ...last, cursor: 8 }]],
  ["empty continuation", [first, { ...last, entities: [] }]],
  ["incomplete response", [{ ...first, next_offset: undefined }]],
] as const)("does not accept a broken pull: %s", async (_, pages) => {
  const { cloud, rpc } = makeTransport(...pages.map(ok));
  await expect(cloud.pull(5)).rejects.toThrow("invalid_sync_snapshot");
  expect(rpc).toHaveBeenCalledTimes(pages.length);
});

it("rechecks the owner before requesting the next page", async () => {
  const { cloud, auth, rpc } = makeTransport(ok(first), ok(last));
  auth.getUser
    .mockResolvedValueOnce({
      data: { user: { id: uid, email_confirmed_at: "yes" } },
    })
    .mockResolvedValueOnce({
      data: { user: { id: crypto.randomUUID(), email_confirmed_at: "yes" } },
    });
  await expect(cloud.pull(-1)).rejects.toThrow("auth_required");
  expect(rpc).toHaveBeenCalledTimes(1);
});

it.each([
  [0, "network_unavailable"],
  [400, "sync_deferred"],
] as const)(
  "restarts an interrupted pull from the durable cursor, status %i",
  async (status, code) => {
    const repo = new LocalRepository("member:" + crypto.randomUUID());
    const { cloud, rpc } = makeTransport(
      ok(first),
      { status, error: { message: status ? "snapshot_expired" : "offline" } },
      ok(first),
      ok({ ...last, collectionOwnedIds: ["fixture-a"] }),
    );
    const apply = vi.fn();
    const engine = new SyncEngine(
      repo,
      { apply, pull: cloud.pull.bind(cloud) },
      { singlePullWhenIdle: true },
    );
    try {
      await repo.initialize();
      await repo.mutate((s) => {
        s.hydrated = true;
        s.cursor = 5;
        s.entities["habits:old"] = row("old");
        s.sync = { phase: "waiting", finalPullPending: true };
      });
      await expect(engine.run()).rejects.toThrow(code);
      const state = await repo.state();
      expect(Object.keys(state.entities)).toEqual(["habits:old"]);
      expect(state.cursor).toBe(5);
      expect(state.sync?.finalPullPending).toBe(true);
      expect(wantsBackgroundBackup(state)).toBe(true);
      await engine.run();
      expect(rpc.mock.calls.map((c) => c[1])).toEqual([
        { p_cursor: 5 },
        { p_cursor: 5, p_snapshot: snapshot, p_offset: 1 },
        { p_cursor: 5 },
        { p_cursor: 5, p_snapshot: snapshot, p_offset: 1 },
      ]);
      const done = await repo.state();
      expect(Object.keys(done.entities).sort()).toEqual([
        "habits:a",
        "habits:b",
        "habits:old",
      ]);
      expect(done.sync?.phase).toBe("succeeded");
      expect(done.sync?.finalPullPending).toBeUndefined();
      expect(done.cursor).toBe(7);
      expect(done.collectionOwnedIds).toEqual(["fixture-a"]);
      expect(apply).not.toHaveBeenCalled();
    } finally {
      repo.close();
    }
  },
);

it("keeps the exact pending operation and local data on a partial page", async () => {
  const repo = new LocalRepository("member:" + crypto.randomUUID());
  const { cloud } = makeTransport(ok(first), ok({ ...last, cursor: 8 }));
  const apply = vi.fn();
  try {
    await repo.initialize();
    await repo.ensureDay();
    await repo.create({
      id: crypto.randomUUID(),
      title: "오프라인",
      timeGroup: "day",
      anytime: true,
      icon: "📚",
      alarmEnabled: false,
      memo: "기존 메모",
      completed: false,
      rating: 0,
    });
    const before = await repo.state();
    expect(before.outbox.length).toBeGreaterThan(0);
    await expect(
      new SyncEngine(repo, { apply, pull: cloud.pull.bind(cloud) }).run(),
    ).rejects.toThrow("invalid_sync_snapshot");
    const after = await repo.state();
    expect(after.outbox).toEqual(before.outbox);
    expect(after.entities).toEqual(before.entities);
    expect(after.hydrated).toBe(before.hydrated);
    expect(apply).not.toHaveBeenCalled();
  } finally {
    repo.close();
  }
});
