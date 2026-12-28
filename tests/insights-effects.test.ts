import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { basicEffect, effects, type EffectId } from "@/components/practice-effect";
import { completionDelay } from "@/components/check-sparkles";
import { effectDuration } from "@/components/effect-art";
import { BASE_COLLECTIONS } from "@/lib/constellation/collections";
import { StoreEffects } from "@/components/store-effects";
import { initialTrial, updateTrial } from "../mobile/packaged-guest/qa-effects";

it("starts with the free effect and separates purchase, ownership and application", () => {
  let state = initialTrial;
  const products = ["rain", "meteor", "petals", "aurora"] as const;
  for (const id of products) {
    const previous = state.active;
    const buy = { type: "buy", id } as const;
    const apply = { type: "apply", choice: { id } } as const;
    expect(updateTrial(state, apply)).toBe(state);
    state = updateTrial(state, buy);
    expect(state.active).toBe(previous);
    expect(updateTrial(state, buy)).toBe(state);
    state = updateTrial(state, apply);
    expect(state.active).toEqual({ id });
  }
  state = updateTrial(state, { type: "apply", choice: basicEffect });
  expect(state.active).toEqual(basicEffect);
  expect(state.owned).toEqual(["basic", ...products]);
  expect(initialTrial.owned).toEqual(["basic"]);
});

it("offers four previews without trial capabilities or Play actions on the regular store", () => {
  const page = renderToStaticMarkup(
    createElement(StoreEffects, {
      inventory: false,
      closeInventory: () => {},
    }),
  );
  for (const id of Object.keys(effects) as EffectId[]) expect(page).toContain(effects[id].name);
  expect(page.match(/900원/g)).toHaveLength(4);
  expect(page).toContain("홈에서 체험");
  expect(page).toContain("구매 가능한 효과");
  expect(page).toContain("체크 효과 다시 보기");
  expect(page).not.toContain("체크 효과 비교");
  expect(page).not.toMatch(/효과 강도|풍성하게|data-strength/);
  expect(page).toContain("판매 준비 중");
  expect(page).not.toMatch(/구매 체험|홈에 적용하기|data-qa-effects/);
});

it("renders the supplied home artwork for every collection and stage", () => {
  for (const collection of BASE_COLLECTIONS) {
    for (const homeArt of collection.stages) {
      const markup = renderToStaticMarkup(
        createElement(StoreEffects, { inventory: false, closeInventory: () => {}, homeArt }),
      );
      expect(markup).toContain(`<img src="${homeArt.homeSrc}"`);
    }
  }
});

it("keeps each paid effect visible through its last frame even after a slow save", () => {
  expect(completionDelay(0)).toBe(900);
  expect(completionDelay(effectDuration.basic)).toBe(900);
  expect(completionDelay(0, 1200)).toBe(0);
  for (const [id, ms] of Object.entries({ rain: 1030, meteor: 950, petals: 994, aurora: 970 })) {
    const duration = effectDuration[id as EffectId];
    expect(duration).toBe(ms);
    expect(completionDelay(duration)).toBe(ms);
    expect(completionDelay(duration, 1200)).toBe(ms);
  }
});
