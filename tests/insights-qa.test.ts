import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { exampleRecords, previewPolicy, useQaPreview } from "../mobile/packaged-guest/qa-insights";
import { atCapacity } from "@/lib/insights/plus";
import { available, project, validWeeks } from "@/lib/insights/records";
import { links } from "@/lib/insights/engine";
import { discoveries } from "@/lib/insights/discovery";
import { unlocked } from "@/components/insights";

it("starts free and uses the same allowance check without creating a purchase", () => {
  function Toolbar() {
    return useQaPreview().controls;
  }
  const html = renderToStaticMarkup(createElement(Toolbar));
  expect(html).toContain("QA · 결제 없음");
  expect(html).toContain("신규 사용자 무료 5개");
  expect(html).toContain("예시 기록 보기");
  expect(html).toContain("stage-trial-v1");
  expect(html).toContain("스테이지 상승 체험");
  for (const label of ["별빛 사슴", "은하 고래", "세계수"]) expect(html).toContain(label);
  const active = Array.from({length: 5}, (_, i) => ({id: String(i)}));
  for (const plan of ["new", "existing", "plus"] as const) {
    const state = previewPolicy(plan);
    expect(state.canBuy).toBe(false);
    expect(state.paid).toBe(plan === "plus");
    expect(atCapacity(state.limited, active.slice(0, 4), [])).toBe(false);
    expect(atCapacity(state.limited, active, [])).toBe(plan === "new");
  }
});

it("runs the normal analysis pipeline on isolated, repeatable records", () => {
  const today = "2027-01-04";
  const {book, habits, history} = exampleRecords(today);
  expect(book.complete).toBe(true);
  expect(habits.some(h => h.repeatDays && h.repeatDays.length < 7)).toBe(true);
  for (const span of [12,24] as const) for (const previous of [0,1]) {
    const data = project(history, habits, book, today, span, previous);
    expect(data.rows).toHaveLength(5);
    const weekly = data.rows.filter(row => row.rule);
    expect(weekly.map(row=>row.rule?.mode).sort()).toEqual(["goal","limit"]);
    expect(weekly.every(row=>validWeeks(row).length===span)).toBe(true);
    expect(data.rows.every(available)).toBe(true);
    const signals = links(data.rows);
    expect(signals.length).toBeGreaterThan(0);
    const pool = discoveries(data, signals, []);
    expect(unlocked(pool,false,[])).toHaveLength(1);
    expect(unlocked(pool,true,[])).toHaveLength(3);
  }
});
