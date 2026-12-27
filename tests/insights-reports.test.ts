import { createElement as el } from "react";
import { renderToStaticMarkup as html } from "react-dom/server";
import { it, expect } from "vitest";
import { HabitReport, PairReport } from "@/components/insight-reports";
import type { RecordSeries, WindowData } from "@/lib/insights/records";
import { addCalendarDays as shift } from "@/lib/habits/record-day";
const days = Array.from({ length: 84 }, (_, i) => shift("2026-09-28", i));
const a: RecordSeries = {
  id: "a",
  title: "산책",
  icon: "",
  periods: [],
  values: days.map(() => 1),
  notes: days.map(() => "완료"),
  counts: days.map(() => 1),
};
const data: WindowData = { rows: [a], days };
const render = (h: RecordSeries) => html(el(HabitReport, { h, data }));
it("uses observed days instead of claiming an uninterrupted streak", () => {
  expect(render(a)).toContain("확인한 84일 모두");
  expect(render({ ...a, values: days.map(() => null) })).toContain(
    "아직 확인할 기록이 없어요",
  );
  const page = render({ ...a, values: days.map((_, i) => (i % 7 ? 1 : 0)) });
  expect(page).toContain("다음 예정일 복귀");
  expect(page).toContain("복귀 속도의 변화");
});
it("separates timing of goal attainment, hitting limit, exceeding limit, and exclusions", () => {
  for (const mode of ["goal", "limit"] as const) {
    const rule = { mode, n: 2, once: true };
    const page = render({
      ...a,
      rule,
      periods: days
        .filter((_, i) => i % 7 === 0)
        .map((start, i) => ({
          start,
          rule,
          total: 3,
          first: 0,
          hit: 2,
          over: 4,
          middle: 2,
          valid: i !== 0,
          status: !i ? "exempt" : mode === "goal" ? "achieved" : "over",
        })),
    });
    expect(page).toContain("적응 주");
    expect(page).toContain(
      mode === "goal"
        ? "11주 모두 목표를 달성했어요"
        : "11주 중 11주 한도 초과",
    );
    expect(page).toContain(
      mode === "goal" ? "목표를 채운 날" : "한도에 도달한 날",
    );
    if (mode === "limit") expect(page).toContain("한도를 넘긴 날");
  }
});
it("never displays sparse comparison rates and shows the last lag exclusion", () => {
  const p = html(el(PairReport, { data, a, b: { ...a, id: "b" }, lag: 1 }));
  expect(p).toContain("기간 밖");
  expect(p).toContain("각각 10일");
  expect(p).not.toContain("100%");
  expect(p).not.toContain("NaN");
});

it("breaks perfect observed runs on unknown days but skips unscheduled days", () => {
  const page = render({
    ...a,
    values: [1, null, 1, 1, null, 1],
    notes: ["완료", "예정 없음", "완료", "완료", "미확인", "완료"],
  });
  expect(page).toContain("가장 긴 예정일 연속 실천");
  expect(page).toContain(">3일</strong>");
});
