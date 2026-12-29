import { expect, it, vi } from "vitest";
import { dailyRecordDefaults } from "@/lib/habits/record-defaults";
import {
  dayText,
  openingSelection,
  recordFeedback,
  recordSaveCopy,
  joinMemo,
  memoBudget,
  recordAction,
  recordHint,
  recordWords,
  selection,
  splitMemo,
} from "@/lib/habits/detail-record";

const rule = { mode: "limit", once: true, n: 2 } as const;
const ctx = {
  rule,
  title: "음주 줄이기",
  before: null,
  value: 0,
  total: 2,
  target: 2,
  only: false,
  hasMemo: false,
  memoChanged: false,
};
it("separates an unobserved day from a deliberate zero", () => {
  expect(selection(0, true, false)).toBeNull();
  expect(selection(0, true, true)).toBe(0);
  expect(selection(0, false, false)).toBe(0);
  expect(
    recordHint({ ...ctx, value: null, hasMemo: true, memoChanged: true }),
  ).toContain("미확인 유지");
  expect(
    recordHint({ ...ctx, before: 0, hasMemo: true, memoChanged: true }),
  ).toContain("없음 유지");
  expect(recordAction(null, true, false)).toBe("기록·메모 수정");
  expect(recordAction(0, false, true)).toBe("메모 남기기");
});
it("predicts arrival, unchanged totals, excess and recovery including a zero limit", () => {
  expect(recordHint(ctx)).toContain("한도 유지");
  expect(recordHint({ ...ctx, total: 1, value: 1 })).toContain("한도 도달");
  expect(recordHint({ ...ctx, value: 1 })).toContain("1일 초과");
  expect(recordHint({ ...ctx, before: 1, total: 3 })).toContain("돌아와요");
  expect(
    recordHint({ ...ctx, rule: { ...rule, n: 0 }, target: 0, total: 0 }),
  ).toContain("유지 중");
  expect(
    recordHint({
      ...ctx,
      value: 1,
      rule: { ...rule, n: 0 },
      target: 0,
      total: 0,
    }),
  ).toContain("초과");
});
it("uses actual units and the correct period", () => {
  expect(dayText(1, "금연", rule)).toBe("흡연");
  expect(dayText(1, "커피", rule)).toBe("발생");
  expect(dayText(1, "운동", { ...rule, mode: "goal" })).toBe("완료");
  expect(dayText(2, "운동", { ...rule, once: false })).toBe("2회");
  expect(
    recordHint({
      ...ctx,
      rule: undefined,
      current: false,
      value: 1,
      total: 1,
      target: 5,
    }),
  ).toContain("지난주 2일");
});
it("reserves chip separators in the 500 character payload and preserves legacy text", () => {
  const tags = ["뿌듯함", "상쾌함"];
  const body = "가".repeat(memoBudget(tags));
  expect(joinMemo(body, tags)).toHaveLength(500);
  const words = recordWords("물 마시기");
  for (const input of [
    "내가 쓴 뿌듯함의 기록",
    " · 뿌듯함",
    "상쾌함 · 상쾌함",
    "메모 · 뿌듯함 · 내용",
    joinMemo(body, tags),
  ]) {
    const value = splitMemo(input, words);
    expect(joinMemo(value.body, value.tags)).toBe(input);
  }
  expect(splitMemo(joinMemo(body, tags), words)).toEqual({ body, tags });
});

it("suggests completion only for an untouched binary practice today", () => {
  const initial = { today: true, only: false, previous: false, memo: "" };
  const goal = { mode: "goal", once: true, n: 3 } as const;
  expect(openingSelection(0, initial)).toBe(1);
  expect(openingSelection(0, { ...initial, rule: goal })).toBe(1);
  for (const change of [
    { today: false },
    { previous: true },
    { memo: "쉬기" },
    { only: true, rule: goal },
    { rule },
    { rule: { ...goal, once: false } },
  ]) {
    expect(openingSelection(0, { ...initial, ...change })).toBe(0);
  }
  expect(openingSelection(null, { ...initial, rule })).toBeNull();
  expect(
    openingSelection(2, { ...initial, rule: { ...goal, once: false } }),
  ).toBe(2);
  expect(recordAction(0, true, false)).toBe("기록 수정");
  expect(recordAction(0, false, false)).toBe("기록하기");
});

it("keeps the outcome next to the submit action for both text and chips", () => {
  const note = {
    title: "물 마시기",
    original: 0,
    value: 1,
    hasMemo: true,
    memoChanged: true,
    only: false,
  };
  expect(recordSaveCopy(note)).toEqual({
    label: "실천 완료하기",
    note: "실천 완료와 메모가 함께 저장돼요.",
  });
  expect(recordSaveCopy({ ...note, value: 0 })).toEqual({
    label: "메모 저장",
    note: "실천 상태는 그대로 두고 메모만 저장해요.",
  });
  expect(recordSaveCopy({ ...note, original: 1 }).label).toBe("수정 완료");
  expect(recordSaveCopy({ ...note, original: 1, value: 0 }).label).toBe(
    "실천 취소",
  );
  expect(
    recordSaveCopy({ ...note, original: null, value: null, rule }).note,
  ).toContain("미확인 유지");
  expect(
    recordSaveCopy({
      ...note,
      original: null,
      value: 0,
      rule,
      title: "음주 줄이기",
    }).note,
  ).toContain("음주 없음");
});

it("only rewards increases and distinguishes the weekly threshold from a repetition", () => {
  const multi = { mode: "goal", once: false, n: 5 } as const;
  expect(recordFeedback(0, 0, 2)).toBeUndefined();
  expect(recordFeedback(0, 1, 0, rule)).toBeUndefined();
  expect(recordFeedback(0, 1, 0)).toEqual({ kind: "complete", from: 0, to: 1 });
  expect(recordFeedback(0, 1, 0, { ...multi, once: true })?.kind).toBe(
    "complete",
  );
  expect(recordFeedback(1, 2, 3, multi)).toEqual({
    kind: "increment",
    from: 3,
    to: 4,
  });
  expect(recordFeedback(1, 3, 3, multi)).toEqual({
    kind: "complete",
    from: 3,
    to: 5,
  });
  expect(recordFeedback(3, 1, 5, multi)).toEqual({
    kind: "decrease",
    from: 5,
    to: 3,
  });
});

it("remembers a declined suggestion only for this scope and record day", () => {
  const cache = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => cache.get(key),
    setItem: (key: string, value: string) => cache.set(key, value),
  });
  try {
    const day = "2026-12-21";
    dailyRecordDefaults("guest", day).remember("water");
    expect(dailyRecordDefaults("guest", day).declined("water")).toBe(true);
    expect(dailyRecordDefaults("other", day).declined("water")).toBe(false);
    expect(dailyRecordDefaults("guest", "2026-12-22").declined("water")).toBe(
      false,
    );
    expect(dailyRecordDefaults("guest", day).declined("walk")).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});
