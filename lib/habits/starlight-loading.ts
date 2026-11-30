import type { Snapshot } from "./repository";
import type { RecordErrorSource } from "./record-storage-view";
import { resolveSyncNotice, SYNC_CONNECTION_WAITING } from "./sync-notice-policy";
import { startupDataReady } from "./time-tab";

/** Ephemeral presentation stages; never persisted or used as sync authority. */
export type SyncProgressPhase = "syncing" | "checking-account" | "fetching" | "saving" | "preparing-today";
export type LoadingPhase = SyncProgressPhase | "opening-device" | "waiting-for-sync";

export const loadingPhaseLabel: Record<LoadingPhase, string> = {
  "opening-device": "이 기기의 기록을 확인하고 있어요",
  "waiting-for-sync": "회원 기록을 불러올 준비를 하고 있어요",
  "checking-account": "계정 정보를 확인하고 있어요",
  fetching: "클라우드 기록을 가져오고 있어요",
  saving: "이 기기에 기록을 저장하고 있어요",
  "preparing-today": "오늘의 하루를 준비하고 있어요",
  syncing: "클라우드 기록과 변경사항을 확인하고 있어요",
};

type Input = {
  snapshot: Snapshot | null;
  member: boolean;
  status: string;
  error: string;
  errorSource?: RecordErrorSource;
  online: boolean;
  syncPhase: SyncProgressPhase | null;
  startupPhase: LoadingPhase;
};
export type StartupLoadingView =
  | { kind: "ready" }
  | { kind: "loading"; phase: LoadingPhase; canRetry: boolean }
  | { kind: "offline" | "retry" | "auth" | "storage" };

/** Readiness is local and account-scoped, not the last cloud sync result. */
export function startupLoadingView(input: Input): StartupLoadingView {
  const { snapshot, member, status, error, errorSource, online, syncPhase, startupPhase } = input;
  if (snapshot && startupDataReady(member, snapshot)) return { kind: "ready" };
  const notice = resolveSyncNotice(error, false);
  if (status === "로그인 필요" || status === "로그인 확인 필요" ||
      status === "인증 만료" || notice?.kind === "auth" ||
      error.startsWith("인증을 다시 확인해주세요.") || snapshot?.state.sync?.phase === "auth_required")
    return { kind: "auth" };
  if (status === "저장 확인 필요" || errorSource === "storage" || notice?.kind === "storage" ||
      (!errorSource && notice?.kind === "other"))
    return { kind: "storage" };
  // Opening verified local storage is possible offline. Only an unhydrated
  // member needs the network; never replace a guest/local opening with an error.
  if (member && snapshot) {
    if (!snapshot.state.hydrated && !online) return { kind: "offline" };
    if (syncPhase && online) return { kind: "loading", phase: syncPhase, canRetry: false };
    if (snapshot.state.sync?.phase === "failed" || notice?.kind === "sync" ||
        error === SYNC_CONNECTION_WAITING || snapshot.state.sync?.error)
      return { kind: online ? "retry" : "offline" };
    return {
      kind: "loading",
      phase: snapshot.state.hydrated ? "preparing-today" : "waiting-for-sync",
      canRetry: online,
    };
  }
  return { kind: "loading", phase: startupPhase, canRetry: false };
}
