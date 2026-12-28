import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PlusStore } from "@/components/plus-store";
import { storeAccess, type Plus, type PlayReceipt } from "@/lib/insights/plus";
import {
  directPair,
  discoveryAccess,
  storeContent,
} from "@/lib/insights/store";
import { compare, type Link } from "@/lib/insights/engine";
import type { RecordSeries } from "@/lib/insights/records";

const receipt: PlayReceipt = {
  state: "ready",
  start: 100,
  installed: 101,
  price: "₩3,900",
  owned: false,
};
const legacy: Plus = {
  limited: false,
  paid: false,
  legacy: true,
  canBuy: true,
  busy: false,
  checking: false,
  playState: "ready",
  price: "€2.59",
  notice: "",
  restore: async () => {},
  buy: () => {},
};
const paid: Plus = { ...legacy, paid: true, canBuy: false, playState: "owned" };
const fresh = { ...legacy, legacy: false, limited: true };
const pair: Link = {
  a: "a",
  b: "b",
  lag: 1,
  diff: 0.25,
  min: 16,
  corrected: 0.01,
};
const pool = ["다시 시작하는 힘", "습관 연관성", "첫 실천 시점"].map(
  (kind, i) => ({
    kind,
    id: "a",
    key: String(i),
    value: 0.25,
    title: "숨겨야 하는 제목",
    detail: "개인 메모",
    message: "집계 결과",
    pair: i === 1 ? pair : undefined,
  }),
);
function row(
  id: string,
  title: string,
  values: RecordSeries["values"] = Array(84).fill(1),
): RecordSeries {
  return { id, title, values, periods: [], icon: "", counts: [], notes: [] };
}
const rows = [row("a", "달리기"), row("b", "독서 30분")];
function page(plus: Plus, count = 3) {
  return renderToStaticMarkup(
    createElement(PlusStore, {
      plus,
      content: storeContent(plus, count, [], discoveryAccess([], []), []),
      back: () => {},
      visit: () => {},
    }),
  );
}

it("keeps sales and the registration limit off even with configured native metadata", () => {
  expect(storeAccess(receipt)).toMatchObject({ limited: false, canBuy: false });
  expect(storeAccess({ ...receipt, owned: true, state: "owned" }).paid).toBe(
    true,
  );
  expect(page({ ...legacy, ...storeAccess(receipt) })).toContain(
    "플러스 출시 준비 중",
  );
});
it("subtracts visible free slots from visible paid slots across all 15 visibility cases", () => {
  for (let n = 0; n <= 3; n++) {
    const items = pool.slice(0, n);
    for (let mask = 0; mask < 2 ** n; mask++) {
      const hidden = items.filter((_, i) => mask & (1 << i)).map((f) => f.key);
      const x = discoveryAccess(items, hidden);
      expect(x.free).toEqual(n && !(mask & 1) ? [pool[0]] : []);
      expect(x.extra).toEqual(
        items.filter((_, i) => i > 0 && !(mask & (1 << i))),
      );
      expect(x.paid).toEqual([...x.free, ...x.extra]);
    }
  }
});
it("shows 5 / 4 / 4 in order and badges only near the free allowance", () => {
  const order = (p: Plus) =>
    storeContent(p, 4, [], discoveryAccess([], []), []).features.map(
      (f) => f.id,
    );
  expect(order(fresh)).toEqual(["limit", "week", "single", "link", "pair"]);
  expect(order(legacy)).toEqual(["link", "pair", "week", "single"]);
  expect(order(paid)).toEqual(["week", "single", "link", "pair"]);
  for (const count of [0, 1, 2, 3]) {
    expect(page(fresh, count)).toContain("플러스 무제한 · 무료 5개");
    expect(page(fresh, count)).not.toContain("개 사용");
  }
  expect(page(fresh, 4)).toContain("무료 5개 중 4개 사용");
  for (const count of [5, 6, 60]) {
    expect(page(fresh, count)).toContain("무료 5개 모두 사용");
    expect(page(fresh, count)).not.toContain("무료 5개 중");
  }
  expect(page(fresh, 5)).toContain("습관을 6개 이상 등록할 수 있어요");
  expect(page(legacy, 9)).not.toContain("무료 5개");
  expect(page(paid, 9)).not.toContain("무료 5개");
  const owned = page(paid);
  expect(owned).toContain("구매 정보");
  expect(owned).not.toMatch(/상세 분석 보기|구매하기|구매 복원|자동 갱신/);
  expect(owned.match(/<li>/g)).toHaveLength(4);
});
it("uses visible topics, then qualifying pairs, then eligible rows, without leaking user text", () => {
  const counts = discoveryAccess(pool, []);
  const result = storeContent(legacy, 2, rows, counts, [pair]);
  expect(result.caption).toContain("달리기와 독서의 관계 등 2개");
  expect(storeContent(paid, 2, rows, counts, [pair]).features[0]).toMatchObject(
    { badge: "3개", detail: "달린 다음 날엔 독서를 더 자주 했어요" },
  );
  const redacted = storeContent(
    legacy,
    2,
    [row("a", "달리기 비밀"), rows[1]],
    discoveryAccess(pool, ["2"]),
    [pair],
  );
  expect(redacted.caption).toBe("추가 발견 1개 · 두 습관의 관계");
  expect(JSON.stringify(redacted)).not.toMatch(/비밀|숨겨야|개인 메모/);
  const none = discoveryAccess(pool, ["0", "1", "2"]);
  expect(storeContent(legacy, 2, rows, none, [pair]).caption).toContain(
    "추천 습관 조합 1개",
  );
  expect(storeContent(legacy, 2, rows, none, []).caption).toContain(
    "습관 2개의 실천 패턴",
  );
  expect(storeContent(legacy, 0, [], none, []).caption).toContain(
    "기록을 조금 더",
  );
  expect(storeContent(paid, 2, rows, none, []).features[0].detail).toBe(
    "숨긴 발견 다시 보기",
  );
});
it("keeps purchase eligibility independent of record volume and localizes from Play only", () => {
  expect(page(legacy)).toContain("€2.59에 플러스 구매하기");
  expect(page(legacy)).not.toContain("3,900");
  for (const patch of [
    { busy: true },
    { checking: true },
    { price: "" },
    { price: "  " },
    ...(["pending", "unavailable", "invalid", "disabled"] as const).map(
      (playState) => ({ playState, canBuy: false }),
    ),
  ]) {
    const screen = page({ ...legacy, ...patch });
    expect(screen).not.toContain("구매하기");
    expect(screen).toMatch(/class="store-buy" disabled/);
  }
});
it("chooses an aligned pair with both arms observed even if the first habit is sparse", () => {
  const a = row("a", "x", [...Array(10).fill(1), ...Array(10).fill(0), null]);
  const b = row("b", "y", [null, ...Array(20).fill(1)]);
  const sparse = row("c", "z", Array(21).fill(null));
  expect(compare(a, b, 0, 3).decision).toBe("insufficient");
  expect(compare(a, b, 1, 3).decision).not.toBe("insufficient");
  expect(directPair([sparse, a, b])).toEqual({ a: "a", b: "b", lag: 1 });
  b.values[20] = null;
  expect(directPair([sparse, a, b])).toBeUndefined();
});
