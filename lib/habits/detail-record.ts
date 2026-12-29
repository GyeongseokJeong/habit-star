import type { Rule } from "./weekly-policy";
import { limitActivity, ruleUnit } from "./weekly-labels";
import { MEMO_MAX_LENGTH } from "./memo-keywords";

export type Selection = number | null;
export function activityName(title: string) {
  return limitActivity(title) || "발생";
}
export function recordWords(title: string, rule?: Rule) {
  if (rule?.mode === "limit") {
    switch (limitActivity(title)) {
      case "음주":
        return ["회식", "친구 모임", "가족 모임", "혼자", "특별한 날"];
      case "흡연":
        return ["식사 후", "휴식 시간", "스트레스", "모임", "습관적으로"];
      default:
        return ["스트레스", "피곤함", "모임", "혼자", "특별한 날"];
    }
  }
  if (/운동|러닝|걷기|달리기|헬스/.test(title))
    return ["개운함", "뿌듯함", "힘들었음", "한계 돌파", "가벼운 운동"];
  if (/물|수분/.test(title))
    return ["상쾌함", "뿌듯함", "힘들었음", "아침에 성공", "잊을 뻔했어요"];
  return ["뿌듯함", "상쾌함", "힘들었음", "몰입도 100%", "피로 극복"];
}

// Keep the original single memo field. Only peel complete trailing chip tokens.
// A memo with no edits must always round-trip byte for byte.
export function splitMemo(memo: string, words: string[]) {
  const parts = memo.split(" · ");
  const tags: string[] = [];
  while (parts.length && words.includes(parts[parts.length - 1]))
    tags.unshift(parts.pop()!);
  const body = parts.join(" · ");
  if (joinMemo(body, tags) !== memo || new Set(tags).size !== tags.length)
    return { body: memo, tags: [] as string[] };
  return { body, tags };
}
export function joinMemo(body: string, tags: string[]) {
  return [...(body ? [body] : []), ...tags].join(" · ");
}
export function memoBudget(tags: string[]) {
  return Math.max(
    0,
    MEMO_MAX_LENGTH - tags.reduce((n, t) => n + t.length + 3, 0),
  );
}
export function dayText(
  value: Selection | "unknown",
  title: string,
  rule?: Rule,
) {
  if (value === null) return "—";
  if (value === "unknown") return "미확인";
  if (rule && !rule.once) return value + "회";
  if (rule?.mode === "limit") return value ? activityName(title) : "없음";
  return value ? "완료" : "미완료";
}
export function recordAction(
  original: Selection,
  hasMemo: boolean,
  only: boolean,
) {
  if (only) return hasMemo ? "메모 수정" : "메모 남기기";
  if (original) return "기록 수정";
  if (hasMemo) return original === null ? "기록·메모 수정" : "기록 수정";
  return "기록하기";
}
export function selection(count: number, limit: boolean, zero: boolean) {
  return limit && !count && !zero ? null : count;
}
export function recordHint({
  rule,
  before,
  value,
  total,
  target,
  only,
  memoChanged,
  hasMemo,
  title,
  partial = false,
  current = true,
}: {
  rule?: Rule;
  before: Selection;
  value: Selection;
  total: number;
  target: number;
  only: boolean;
  memoChanged: boolean;
  hasMemo: boolean;
  title: string;
  partial?: boolean;
  current?: boolean;
}) {
  const period = current ? "이번 주" : "지난주";
  const n = total - (before ?? 0) + (value ?? 0);
  const unit = rule ? ruleUnit(rule) : "일";
  const limit = rule?.mode === "limit";
  if (before === value) {
    if (memoChanged)
      return (
        (hasMemo ? "메모만 저장해요" : "메모를 지워요") +
        " · " +
        dayText(before ?? "unknown", title, rule) +
        " 유지"
      );
    if (only) return "주간 목표를 달성해 메모만 남길 수 있어요.";
    if (value === null) return "선택 없이 메모만 남기면 미확인으로 유지돼요.";
    if (!limit) return period + " 실천 " + n + " / " + target + unit;
  }
  if (limit) {
    const label = activityName(title) + " 기록 " + n + unit;
    if (partial && !current) return label + " · 적응 주";
    if (n > target) return label + " · 한도 " + (n - target) + unit + " 초과";
    if (total > target) return label + " · 한도 이내로 돌아와요";
    if (!target) return label + " · 유지 중";
    if (n === target)
      return label + (total === target ? " · 한도 유지" : " · 한도 도달");
    return label + " · 한도 이내";
  }
  if (partial && !current && n < target) return "첫 주는 기록만 남겨요";
  if (n >= target)
    return rule
      ? "저장하면 주간 목표를 달성해요"
      : "저장하면 예정된 날을 모두 채워요";
  if (rule && current && !partial)
    return "저장하면 목표까지 " + (target - n) + "회 남아요";
  return "저장하면 " + period + " " + n + unit + " 실천으로 바뀌어요";
}

// The suggested choice belongs to the form. The stored selection remains
// the baseline for the patch, preview, undo and concurrent edit checks.
export function openingSelection(
  original: Selection,
  {
    today,
    memo,
    rule,
    previous,
    only,
  }: {
    today: boolean;
    memo: string;
    rule?: Rule;
    previous: boolean;
    only: boolean;
  },
): Selection {
  return today &&
    !only &&
    !previous &&
    original === 0 &&
    !memo &&
    (!rule || (rule.mode === "goal" && rule.once))
    ? 1
    : original;
}

export type RecordFeedback = {
  kind: "complete" | "increment" | "decrease";
  from: number;
  to: number;
};
export function recordFeedback(
  before: number,
  after: number,
  total: number,
  rule?: Rule,
): RecordFeedback | undefined {
  if (rule?.mode === "limit" || before === after) return;
  const to = total + after - before;
  const kind =
    after < before
      ? "decrease"
      : !rule || rule.once || (total < rule.n && to >= rule.n)
        ? "complete"
        : "increment";
  return { kind, from: total, to };
}

export function recordSaveCopy({
  original,
  value,
  rule,
  memoChanged,
  hasMemo,
  only,
  title,
}: {
  original: Selection;
  value: Selection;
  rule?: Rule;
  memoChanged: boolean;
  hasMemo: boolean;
  only: boolean;
  title: string;
}) {
  const limit = rule?.mode === "limit";
  const single = !rule || (rule.mode === "goal" && rule.once);
  if (value === original && (memoChanged || only)) {
    const removing = memoChanged && !hasMemo;
    return {
      label: removing
        ? "메모 삭제"
        : single && original
          ? "수정 완료"
          : "메모 저장",
      note: removing
        ? "실천 상태는 그대로 두고 메모를 지워요."
        : single
          ? "실천 상태는 그대로 두고 메모만 저장해요."
          : "메모만 저장해요 · " +
            dayText(original ?? "unknown", title, rule) +
            " 유지",
    };
  }
  if (!limit && original && !value) {
    return {
      label: "실천 취소",
      note: hasMemo
        ? memoChanged
          ? "실천을 취소하고 메모는 저장해요."
          : "실천을 취소해도 메모는 남아요."
        : undefined,
    };
  }
  if (single && !original && value === 1) {
    return {
      label: "실천 완료하기",
      note: hasMemo ? "실천 완료와 메모가 함께 저장돼요." : undefined,
    };
  }
  const note =
    hasMemo && value !== original
      ? (limit && rule.once
          ? value
            ? activityName(title) + "함"
            : activityName(title) + " 없음"
          : value + "회") + " 기록과 메모가 함께 저장돼요."
      : undefined;
  return {
    label: original || (limit && original === 0) ? "수정 완료" : "기록 저장",
    note,
  };
}
