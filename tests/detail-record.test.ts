import { expect, it } from "vitest";
import {
  dayText,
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
