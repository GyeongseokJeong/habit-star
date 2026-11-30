import { describe, expect, it, vi } from "vitest";
import { MemberRepository, type Snapshot } from "../lib/habits/repository";
import { SyncEngine, type CloudTransport } from "../lib/habits/sync";
import { startupLoadingView, type SyncProgressPhase } from "../lib/habits/starlight-loading";
import { SYNC_CONNECTION_WAITING } from "../lib/habits/sync-notice-policy";

const day = "2026-11-30";
function snapshot(hydrated = false, today = false): Snapshot {
  return {
    day, habits: [], history: today ? { [day]: [] } : {},
    state: { hydrated, entities: {}, outbox: [], conflicts: [], cursor: 0, timezone: "Asia/Seoul" },
  };
}
type Input = Parameters<typeof startupLoadingView>[0];
const view = (overrides: Partial<Input> = {}) => startupLoadingView({
  snapshot: null, member: false, status: "준비 중", error: "", online: true,
  syncPhase: null, startupPhase: "opening-device", ...overrides,
});

describe("starlight readiness is local, never an inferred cloud percentage", () => {
  it("opens local storage offline and never turns a not-yet-open guest into a fake empty list", () => {
    expect(view({ online: false })).toEqual({ kind: "loading", phase: "opening-device", canRetry: false });
    expect(view({ startupPhase: "checking-account" })).toMatchObject({ phase: "checking-account" });
    expect(view({ snapshot: snapshot(), online: false })).toEqual({ kind: "ready" });
  });
  it("blocks only a not-yet-ready member and preserves real progress steps", () => {
    const member = { member: true, snapshot: snapshot() };
    expect(view(member)).toMatchObject({ kind: "loading", phase: "waiting-for-sync", canRetry: true });
    for (const syncPhase of ["checking-account", "fetching", "saving", "preparing-today"] as const)
      expect(view({ ...member, syncPhase })).toEqual({ kind: "loading", phase: syncPhase, canRetry: false });
    expect(view({ ...member, snapshot: snapshot(true) })).toMatchObject({ kind: "loading", phase: "preparing-today" });
    expect(view({ ...member, snapshot: snapshot(true, true) })).toEqual({ kind: "ready" });
  });
  it("keeps a verified local scope available in offline, failed, and active sync states", () => {
    const ready = { member: true, snapshot: snapshot(true, true) };
    expect(view({ ...ready, online: false })).toEqual({ kind: "ready" });
    expect(view({ ...ready, status: "동기화 실패", error: "동기화하지 못했습니다." })).toEqual({ kind: "ready" });
    expect(view({ ...ready, syncPhase: "fetching" })).toEqual({ kind: "ready" });
    // A detached/revoked scope cannot reuse the previous account's progress.
    expect(view({ status: "로그인 확인 필요", syncPhase: "fetching" })).toEqual({ kind: "auth" });
  });
  it("shows actionable recovery rather than an endless false spinner", () => {
    const member = { member: true, snapshot: snapshot() };
    expect(view({ ...member, online: false, syncPhase: "fetching" })).toEqual({ kind: "offline" });
    expect(view({ ...member, error: SYNC_CONNECTION_WAITING })).toEqual({ kind: "retry" });
    expect(view({ ...member, status: "인증 만료" })).toEqual({ kind: "auth" });
    expect(view({ status: "저장 확인 필요" })).toEqual({ kind: "storage" });
    expect(view({ ...member, error: "동기화하지 못했습니다." })).toEqual({ kind: "retry" });
    expect(view({ ...member, error: "동기화하지 못했습니다.", syncPhase: "fetching" })).toMatchObject({ kind: "loading" });
    member.snapshot.state.sync = { phase: "syncing" };
    expect(view(member)).toMatchObject({ kind: "loading", canRetry: true, phase: "waiting-for-sync" });
    member.snapshot.state.sync = { phase: "failed" };
    expect(view(member)).toEqual({ kind: "retry" });
  });
});

describe("sync progress is observational", () => {
  const empty = { entities: [], cursor: 0, conflicts: [] };
  it("only reports actual stages; a throwing UI observer cannot alter persisted success", async () => {
    const r = new MemberRepository(crypto.randomUUID());
    await r.initialize();
    try {
      const phases: SyncProgressPhase[] = [];
      const cloud: CloudTransport = {
        prepare: vi.fn().mockResolvedValue("Asia/Seoul"),
        pull: vi.fn().mockImplementation(async () => {
          expect(phases.at(-1)).toBe("fetching");
          return empty;
        }),
        apply: vi.fn(),
      };
      await expect(new SyncEngine(r, cloud).run(phase => {
        phases.push(phase);
        throw Error("presentation observer failure");
      })).resolves.toEqual({ status: "completed" });
      expect(phases).toEqual(["checking-account", "fetching", "saving", "fetching", "saving"]);
      expect((await r.state()).sync?.phase).toBe("succeeded");
    } finally { r.close(); }
  });
  it("cannot seed an unverified scope; a committed first pull remains locally usable after a final-pull failure", async () => {
    const r = new MemberRepository(crypto.randomUUID());
    await r.initialize();
    try {
      await r.ensureDay();
      expect(Object.keys((await r.state()).entities)).toEqual([]);
      await expect(new SyncEngine(r, {
        pull: vi.fn().mockResolvedValueOnce(empty).mockRejectedValueOnce(Error("network_unavailable")),
        apply: vi.fn(),
      }).run()).rejects.toThrow("network_unavailable");
      await r.ensureDay();
      const local = await r.load();
      expect(view({ member: true, snapshot: local, online: false })).toEqual({ kind: "ready" });
      expect(local.state.sync?.phase).toBe("waiting");
      expect(local.state.sync?.lastSuccessAt).toBeUndefined();
    } finally { r.close(); }
  });
  it("does not publish a late stage after detaching an account", async () => {
    const r = new MemberRepository(crypto.randomUUID());
    await r.initialize();
    try {
      let release!: (value: typeof empty) => void;
      const pull = vi.fn(() => new Promise<typeof empty>(resolve => { release = resolve; }));
      const phases: SyncProgressPhase[] = [];
      const engine = new SyncEngine(r, { pull, apply: vi.fn() });
      const run = engine.run(phase => phases.push(phase));
      await vi.waitFor(() => expect(pull).toHaveBeenCalledOnce());
      engine.stop();
      release(empty);
      await run;
      expect(phases).toEqual(["fetching"]);
      expect((await r.state()).hydrated).not.toBe(true);
    } finally { r.close(); }
  });
});
