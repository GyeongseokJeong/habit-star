import { createElement as el } from "react";
import { renderToStaticMarkup as html } from "react-dom/server";
import { it, expect } from "vitest";
import { Offer, Readiness, unlocked } from "@/components/insights";
import type { Plus } from "@/lib/insights/plus";
import { access } from "@/lib/insights/plus";
import { ReviewNav } from "@/components/review-nav";
const pool = ["a", "b", "c", "d"].map((key) => ({
  key,
  title: key,
  id: key,
  message: key,
  kind: key,
  value: 1,
  detail: key,
}));
it("limits before muting, so hiding the free insight never rotates in a paid item", () => {
  expect(unlocked(pool, false, [])).toEqual([pool[0]]);
  expect(unlocked(pool, false, ["a"])).toEqual([]);
  expect(unlocked(pool, true, ["b"])).toEqual([pool[0], pool[2]]);
  expect(unlocked(pool, true, [])).toHaveLength(3);
});
it("shows no promised outcomes with sparse data", () => {
  const page = html(
    el(Readiness, { data: { days: [], rows: [] }, signals: [], extra: 0 }),
  );
  expect(page).toContain("기록을 더 모으는 것을 권해요");
  expect(page).not.toContain("구매하기");
});
it("only advertises an increased allowance to new users", () => {
  const offer = (installed: number) => {
    const receipt = {
      installed,
      price: "₩3,900",
      state: "ready" as const,
      owned: false,
      start: 100,
    };
    const plus: Plus = {
      ...access(receipt),
      price: receipt.price,
      checking: false,
      busy: false,
      notice: "",
      restore: undefined,
      buy: () => {},
    };
    return html(el(Offer, { plus, art: "/art.webp" }));
  };
  expect(offer(90)).toContain("기존 사용자는 무료로도");
  expect(offer(100)).not.toContain("기존 사용자는");
  expect(offer(110)).toContain("₩3,900");
});
it("keeps the three review tabs and adds a separate entry", () => {
  const page = html(
    el(ReviewNav, {
      active: "달력",
      fresh: false,
      select: () => {},
      back: () => {},
      help: () => {},
      insights: () => {},
    }),
  );
  expect(page.match(/role="tab"/g)).toHaveLength(3);
  expect(page).toContain("상세 분석");
});
