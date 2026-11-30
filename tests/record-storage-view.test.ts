import { describe, expect, it } from "vitest";
import type { State } from "../lib/habits/repository";
import { recordStorageView } from "../lib/habits/record-storage-view";
import { SYNC_CONNECTION_WAITING } from "../lib/habits/sync-notice-policy";

const savedAt = "2026-11-30T04:00:00.000Z";
const base: State = {
  entities: {}, outbox: [], conflicts: [], cursor: 5, hydrated: true,
  timezone: "Asia/Seoul", localRevision: 3, localSavedAt: savedAt,
  sync: { phase: "succeeded", lastSuccessAt: savedAt,
    lastSuccessLocalRevision: 3, lastSuccessCursor: 5 },
};
const view = (overrides: Partial<Parameters<typeof recordStorageView>[0]> = {}) =>
  recordStorageView({ member: true, state: base, status: "", error: "",
    cloudEnabled: true, online: true, syncInProgress: false, ...overrides });

describe("record storage presentation", () => {
  it("does not treat an unknown or locked scope as guest or saved", () => {
    expect(view({ member: false, state: undefined })).toMatchObject({
      scope: "checking", localReady: false, local: { tone: "waiting" },
    });
    expect(view({ member: false, state: undefined, status: "로그인 확인 필요" })).toMatchObject({
      scope: "locked", localReady: false, local: { tone: "error" }, cloud: { tone: "error" },
    });
    expect(view({ member: true, state: undefined, status: "로그인 필요" }).scope).toBe("locked");
  });
  it("keeps guest local use independent of cloud availability or connectivity", () => {
    for (const cloudEnabled of [true, false]) {
      const guest = view({ member: false, cloudEnabled, online: false });
      expect(guest).toMatchObject({ scope: "guest", localReady: true, home: { tone: "success" },
        cloud: { tone: "neutral" }, pending: 0 });
      expect(guest.lastSuccessAt).toBeUndefined();
    }
  });
  it("does not promise unhydrated member records are saved or available offline", () => {
    const unhydrated = view({ state: { ...base, hydrated: false }, online: false,
      error: SYNC_CONNECTION_WAITING });
    expect(unhydrated).toMatchObject({ localReady: false, local: { tone: "waiting" }, cloud: { tone: "waiting" } });
    expect(unhydrated.cloud.detail).not.toContain("기기 기록은 보존됩니다");
    expect(unhydrated.localSavedAt).toBeUndefined();
  });
  it("retains historical success while offline and counts operations, not records", () => {
    const offline = view({ online: false, state: { ...base, outbox: [{ id: "op" }] as State["outbox"],
      sync: { ...base.sync!, finalPullPending: true } }, error: SYNC_CONNECTION_WAITING });
    expect(offline).toMatchObject({ local: { tone: "success" }, cloud: { title: "인터넷 연결 대기", tone: "waiting" },
      pending: 1, finalPullPending: true, lastSuccessAt: savedAt });
    expect(view({ online: false }).cloud.tone).toBe("waiting");
  });
  it("reports completion only with valid durable proof and no outstanding work", () => {
    expect(view().cloud.tone).toBe("success");
    for (const state of [
      { ...base, localRevision: 4 },
      { ...base, sync: { ...base.sync!, finalPullPending: true as const } },
      { ...base, sync: { ...base.sync!, lastSuccessAt: "invalid" } },
      { ...base, sync: { ...base.sync!, lastSuccessCursor: 6 } },
      { ...base, sync: undefined },
    ]) expect(view({ state }).cloud.tone).toBe("waiting");
    expect(view({ state: { ...base, sync: { ...base.sync!, lastSuccessAt: "invalid" } } }).lastSuccessAt).toBeUndefined();
  });
  it("does not interpret persisted syncing as a live run after process death", () => {
    const state: State = { ...base, sync: { ...base.sync!, phase: "syncing" } };
    expect(view({ state }).cloud.tone).toBe("waiting");
    expect(view({ state, syncInProgress: true }).cloud.tone).toBe("syncing");
  });
  it("does not hide explicit auth, storage, sync, conflict or import errors during offline use", () => {
    expect(view({ online: false, error: "저장하지 못했습니다. 다시 시도해주세요." })).toMatchObject({
      local: { tone: "error" }, home: { tone: "error" } });
    expect(view({ error: "unknown storage error", state: { ...base, sync: { ...base.sync!, phase: "auth_required" } } })).toMatchObject({
      local: { tone: "error", detail: "unknown storage error" }, cloud: { tone: "error", title: "로그인 확인 필요" } });
    expect(view({ online: false, error: "동기화하지 못했습니다. 로컬 기록은 보존됩니다." })).toMatchObject({
      local: { tone: "success" }, cloud: { tone: "error" } });
    for (const phase of ["auth_required", "failed"] as const) {
      expect(view({ online: false, state: { ...base, sync: { ...base.sync!, phase } } })).toMatchObject({
        local: { tone: "success" }, cloud: { tone: "error" } });
    }
    expect(view({ state: { ...base, conflicts: [{ resolved: false }] as State["conflicts"] } })).toMatchObject({
      unresolved: 1, cloud: { tone: "error" } });
    expect(view({ state: { ...base, importJournal: { id: "import", hash: "hash", items: [] } } }).cloud.tone).toBe("error");
  });
});

describe("PR #253 review regressions", () => {
  it("shows the live retry instead of a previous waiting or failed sync", () => {
    for (const error of [SYNC_CONNECTION_WAITING, "동기화하지 못했습니다. 로컬 기록은 보존됩니다."]) {
      const input = { syncInProgress: true, error, state: { ...base, sync: { ...base.sync!, phase: "failed" as const } } };
      expect(view(input).cloud.tone).toBe("syncing");
      expect(view(input).home.tone).toBe("syncing");
      expect(view({ ...input, online: false }).cloud.tone).not.toBe("syncing");
      expect(view({ ...input, syncInProgress: false }).cloud.tone).toBe("error");
    }
    expect(view({ syncInProgress: true, error: "저장하지 못했습니다. 다시 시도해주세요." }).home.tone).toBe("error");
    expect(view({ syncInProgress: true, state: { ...base, sync: { ...base.sync!, phase: "auth_required" } } }).cloud.tone).toBe("error");
    expect(view({ syncInProgress: true, state: { ...base, conflicts: [{ resolved: false }] as State["conflicts"] } }).cloud.tone).toBe("error");
    expect(view({ syncInProgress: true, state: { ...base, importJournal: { id: "import", hash: "hash", items: [] } } }).cloud.tone).toBe("error");
  });

  it("keeps import verification and lock failures in the import area without implying local data loss", () => {
    const messages = [
      "서버와 기기의 기록을 확인하지 못했습니다. 원본과 중단 지점을 보존했으니 동기화 후 재개해주세요.",
      "다른 창에서 기록을 이전하고 있어요.",
    ];
    for (const error of messages) {
      const state: State = { ...base, importJournal: { id: "import", hash: "hash", items: [], phase: "failed" } };
      expect(view({ error, errorSource: "import", state })).toMatchObject({
        local: { tone: "success" }, cloud: { tone: "error", detail: error },
      });
      // A lock can fail before there is an import journal.
      expect(view({ error, errorSource: "import" })).toMatchObject({
        local: { tone: "success" }, cloud: { tone: "error", detail: error },
      });
    }
    expect(view({ error: "QuotaExceededError", errorSource: "storage" })).toMatchObject({
      local: { tone: "error" }, home: { tone: "error" },
    });
    expect(view({ state: undefined, status: "저장 확인 필요", error: "unknown error", errorSource: "import" }).local.tone).toBe("error");
  });
});
