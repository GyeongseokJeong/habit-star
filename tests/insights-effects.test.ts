import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { basicEffect, effects, strengths, type EffectId } from "@/components/practice-effect";
import { StoreEffects } from "@/components/store-effects";
import { initialTrial, updateTrial } from "../mobile/packaged-guest/qa-effects";

it("starts with the free effect and separates purchase, ownership and application", () => {
  let state = initialTrial;
  const products = ["rain", "meteor", "petals", "aurora"] as const;
  for (const id of products) {
    const previous = state.active;
    const buy = { type: "buy", id } as const;
    const apply = { type: "apply", choice: { id, strength: "보통" } } as const;
    expect(updateTrial(state, apply)).toBe(state);
    state = updateTrial(state, buy);
    expect(state.active).toBe(previous);
    expect(updateTrial(state, buy)).toBe(state);
    for (const strength of strengths) {
      state = updateTrial(state, { type: "apply", choice: { id, strength } });
      expect(state.active).toEqual({ id, strength });
    }
  }
  state = updateTrial(state, { type: "apply", choice: basicEffect });
  expect(state.active).toEqual(basicEffect);
  expect(state.owned).toEqual(["basic", ...products]);
  expect(initialTrial.owned).toEqual(["basic"]);
});

it("offers four previews without trial capabilities or Play actions on the regular store", () => {
  const page = renderToStaticMarkup(
    createElement(StoreEffects, {
      homeCard: null,
      inventory: false,
      closeInventory: () => {},
    }),
  );
  for (const id of Object.keys(effects) as EffectId[]) expect(page).toContain(effects[id].name);
  expect(page.match(/900원/g)).toHaveLength(4);
  expect(page).toContain("내 홈에서 미리보기");
  expect(page).toContain("판매 준비 중");
  expect(page).not.toMatch(/구매 체험|홈에 적용하기|data-qa-effects/);
});
