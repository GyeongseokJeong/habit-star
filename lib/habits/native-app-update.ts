export type UpdateStatus =
  "checking" | "unavailable" | "unknown" | "latest" | "available" | "downloading" | "downloaded";
export type UpdateInfo = { status: UpdateStatus; versionCode?: number; percent?: number };
export type NativeUpdateControls = {
  info: UpdateInfo;
  busy: boolean;
  notice: boolean;
  features?: UpdateFeature[];
  welcome: boolean;
  finishWelcome: () => void;
  error: boolean;
  dismiss: () => void;
  act: () => void;
};

export const updateNoticeKey = "byeolharu_play_update_notice_v1";
export function updateOfferKey(info: UpdateInfo): string | null {
  return (info.status === "available" || info.status === "downloaded") &&
    Number.isInteger(info.versionCode) &&
    info.versionCode! > 0
    ? `${info.versionCode}:${info.status}`
    : null;
}
export function shouldShowUpdateNotice(info: UpdateInfo, dismissed: readonly string[]) {
  const offer = updateOfferKey(info);
  return offer !== null && !dismissed.includes(offer);
}
export function rememberUpdateOffer(dismissed: readonly string[], offer: string) {
  return [...new Set([...dismissed, offer])].slice(-12);
}
export function updateActionLabel(status: UpdateStatus) {
  if (status === "available") return "업데이트";
  if (status === "downloading") return "다운로드 중";
  if (status === "downloaded") return "다시 시작";
  return "업데이트 확인";
}
export function updateStatusLabel(info: UpdateInfo, error: boolean) {
  if (error) return "업데이트를 다시 확인해 주세요.";
  switch (info.status) {
    case "checking":
      return "확인 중";
    case "latest":
      return "최신 버전이에요.";
    case "available":
      return "새 버전이 있어요.";
    case "downloading":
      return "다운로드 중이에요.";
    case "downloaded":
      return "업데이트 준비가 끝났어요.";
    default:
      return "업데이트를 확인해 주세요.";
  }
}

export type UpdateFeature = { title: string; description: string };
export type Installation = { versionCode: number; upgraded: boolean };
export type Snooze = { versionCode: number; count: 1 | 2; at: number };
export const retryDelay = 3 * 24 * 60 * 60 * 1000;
export const snoozeKey = "byeolharu_play_snooze_v1";
// Stable across patches. Change only when shipping a different bundled tour.
export const tourKey = "byeolharu_tour_weekly_recaps_v1";

export function shouldWelcome(installation: Installation, seen: boolean) {
  return (
    installation.upgraded === true &&
    Number.isSafeInteger(installation.versionCode) &&
    installation.versionCode > 9 &&
    !seen
  );
}

// Copy is strictly advisory. Only Play determines availability and installation.
export function updateFeatures(value: unknown, versionCode: number): UpdateFeature[] | undefined {
  if (
    !value ||
    typeof value !== "object" ||
    !("versionCode" in value) ||
    value.versionCode !== versionCode ||
    !("features" in value) ||
    !Array.isArray(value.features) ||
    value.features.length !== 3
  )
    return;
  const rows: UpdateFeature[] = [];
  for (const row of value.features) {
    if (
      typeof row?.title !== "string" ||
      !row.title.trim() ||
      row.title.length > 24 ||
      typeof row.description !== "string" ||
      !row.description.trim() ||
      row.description.length > 80
    )
      return;
    rows.push({ title: row.title, description: row.description });
  }
  return rows;
}
export function readSnooze(value: unknown): Snooze | null {
  if (!value || typeof value !== "object" || !("versionCode" in value) || !("at" in value) || !("count" in value))
    return null;
  const { versionCode, at, count } = value;
  if (
    typeof versionCode !== "number" ||
    !Number.isSafeInteger(versionCode) ||
    versionCode < 1 ||
    typeof at !== "number" ||
    !Number.isSafeInteger(at) ||
    at < 0 ||
    (count !== 1 && count !== 2)
  )
    return null;
  return { versionCode, at, count };
}
export function offerMode(versionCode: number, snooze: Snooze | null, now: number, hiddenThisSession: boolean) {
  if (!snooze || snooze.versionCode !== versionCode) return "sheet";
  if (snooze.count === 2) return hiddenThisSession ? "hidden" : "banner";
  return now >= snooze.at && now - snooze.at < retryDelay ? "hidden" : "sheet";
}
