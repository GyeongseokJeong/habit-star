import type { State } from "./repository";
import { SYNC_CONNECTION_WAITING, resolveSyncNotice } from "./sync-notice-policy";
import { syncStatus } from "./sync-status";

export type StorageTone = "success" | "waiting" | "syncing" | "error" | "neutral";
type Status = { title: string; detail: string; tone: StorageTone };
export type RecordErrorSource = "import" | "storage";
type Input = {
  member: boolean;
  state?: State;
  status: string;
  error: string;
  errorSource?: RecordErrorSource;
  online: boolean;
  cloudEnabled: boolean;
  syncInProgress: boolean;
};

const validTime = (value?: string) =>
  value && Number.isFinite(Date.parse(value)) ? value : undefined;

/** Presentation only. Never opens a repository, grants access or schedules sync. */
export function recordStorageView(input: Input) {
  const { member, state, status, error, errorSource, online, cloudEnabled, syncInProgress } = input;
  const notice = resolveSyncNotice(error, false);
  const authMessage = notice?.kind === "auth" || error.startsWith("인증을 다시 확인해주세요.");
  const authRequired = status === "로그인 확인 필요" || status === "로그인 필요" ||
    authMessage || state?.sync?.phase === "auth_required" ||
    state?.importJournal?.phase === "auth_required";
  const scope = state ? (member ? "member" : "guest") : authRequired ? "locked" : "checking";
  const importError = !!error && errorSource === "import";
  // Source tagging is performed where the import transport/domain exception
  // originates. Do not infer it from a journal (a real IDB error can coexist).
  const storageError = status === "저장 확인 필요" || errorSource === "storage" ||
    (!importError && (notice?.kind === "storage" || (notice?.kind === "other" && !authMessage)));
  const localReady = !!state && (!member || state.hydrated === true);
  const local: Status = storageError ? {
    title: "기기 기록 확인 필요", detail: error || "기록 저장소를 확인해 주세요.", tone: "error",
  } : !state ? {
    title: authRequired ? "로그인 확인 필요" : "기기 기록 확인 중",
    detail: authRequired ? "기존 기록에 접근하려면 로그인 확인이 필요해요." : "저장된 기록을 확인하고 있어요.",
    tone: authRequired ? "error" : "waiting",
  } : !localReady ? {
    title: "회원 기록 가져오기 필요", detail: "처음에는 연결된 상태에서 회원 기록을 확인해야 해요.", tone: "waiting",
  } : {
    title: "이 기기에 기록 보관 중", detail: "기기에 저장된 기록은 인터넷 없이도 사용할 수 있어요.", tone: "success",
  };

  const unresolved = state?.conflicts.filter(c => !c.resolved).length ?? 0;
  const pending = member ? state?.outbox.length ?? 0 : 0;
  const finalPullPending = member && state?.sync?.finalPullPending === true;
  const lastSuccessAt = member ? validTime(state?.sync?.lastSuccessAt) : undefined;
  const proved = member && state && lastSuccessAt && syncStatus(true, state) === "클라우드 동기화 완료";
  const cloud: Status = !cloudEnabled ? {
    title: "클라우드 연결 미설정", detail: localReady ? "파일 백업을 이용할 수 있어요." : "클라우드 기능은 아직 설정되지 않았어요.", tone: "neutral",
  } : authRequired ? {
    title: "로그인 확인 필요", detail: authMessage ? error : "클라우드에 연결하려면 다시 로그인해 주세요.", tone: "error",
  } : !state ? {
    title: "클라우드 상태 확인 중", detail: "기록 저장소를 먼저 확인하고 있어요.", tone: "waiting",
  } : !member ? {
    title: "클라우드 백업 사용 안 함", detail: "회원가입 후 클라우드 백업, 새 기기 복원, 웹·다른 기기 동기화를 이용할 수 있어요.", tone: "neutral",
  } : unresolved || state.importJournal || importError ? {
    title: unresolved ? "기록 충돌 확인 필요" : "기록 가져오기 확인 필요",
    detail: importError ? error : "아래에서 기록을 확인하고 이어서 처리해 주세요.", tone: "error",
  // A live online attempt supersedes only prior cloud waiting/failure.
  // Auth, unresolved conflicts/imports and actual local errors stay visible.
  } : online && syncInProgress ? {
    title: "클라우드 동기화 중", detail: "변경사항과 클라우드 기록을 확인하고 있어요.", tone: "syncing",
  } : state.sync?.phase === "failed" || notice?.kind === "sync" ? {
    title: "동기화 실패", detail: notice?.kind === "sync" ? error : "연결을 확인하고 다시 시도해 주세요.", tone: "error",
  } : !online ? {
    title: "인터넷 연결 대기",
    detail: localReady ? SYNC_CONNECTION_WAITING : "인터넷에 연결되면 회원 기록을 확인할 수 있어요.",
    tone: "waiting",
  } : proved && error !== SYNC_CONNECTION_WAITING ? {
    title: "클라우드 동기화 완료", detail: "마지막으로 확인한 변경사항을 클라우드와 동기화했어요.", tone: "success",
  } : {
    title: "동기화 대기", detail: "연결이 가능할 때 동기화를 진행해요. 지금 동기화를 선택할 수도 있어요.", tone: "waiting",
  };
  // The home summary prioritizes a real error, then unready local storage,
  // then the cloud state for members. Guest cloud membership is optional.
  const home = local.tone === "error" ? local : cloud.tone === "error" ? cloud :
    !localReady || !member || !cloudEnabled ? local : cloud;
  return { scope, local, cloud, home, localReady, pending, unresolved, finalPullPending, lastSuccessAt,
    authRequired, localSavedAt: localReady ? validTime(state?.localSavedAt) : undefined };
}
