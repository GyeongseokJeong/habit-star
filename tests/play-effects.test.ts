import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import products from "../mobile/play-products.json";
import { effectAccess, type EffectInventory } from "../mobile/packaged-guest/play-effects";
import { playStoreConfig, renderPlayPlugin } from "../mobile/scripts/play-store.mjs";
import { effects } from "@/components/practice-effect";

const pkg = "app.byeolharu.android";
const key = generateKeyPairSync("rsa", { modulusLength: 2048 })
  .publicKey.export({ type: "spki", format: "der" })
  .toString("base64");
const env = {
  NODE_ENV: "test" as const,
  BYEOLHARU_ANDROID_RELEASE: "1",
  BYEOLHARU_PLAY_SEQUENCE: "5",
  BYEOLHARU_EFFECTS_PLAY_PUBLIC_KEY: key,
  BYEOLHARU_STORE_MODE: "internal",
};
const snapshot: EffectInventory = {
  mode: "internal",
  result: "complete",
  items: {
    rain: { state: "ready", price: "€1.49" },
    meteor: { state: "pending", price: "₩900" },
    petals: { state: "owned", price: "" },
    aurora: { state: "offline", price: "" },
  },
};
it("links only the four paid effects to the internal catalog and never consumes them", () => {
  expect(Object.keys(products)).toEqual(Object.keys(effects).filter((id) => id !== "basic"));
  const code = renderPlayPlugin(
    readFileSync("mobile/native/ByeolharuEffectsPlugin.java.template", "utf8"),
    pkg,
    env,
  );
  for (const [id, sku] of Object.entries(products)) {
    expect(sku).toBe("byeolharu_effect_" + id);
    expect(code).toContain('products.put("' + id + '", "' + sku + '");');
  }
  expect(code).not.toMatch(/__\w+__|byeolharu_plus|consumeAsync|out.put\(.*[Tt]oken/);
  expect(code).toContain("verifier.verify");
  expect(code).toContain("Purchase.PurchaseState.PURCHASED && valid(match)");
  expect(code).toContain("client.acknowledgePurchase");
  expect(code).toContain("option.getFormattedPrice()");
  expect(code).toContain('call.getString("price", "").equals(prices.get(target))');
});
it("defaults to no Play checkout and rejects invalid build combinations", () => {
  expect(playStoreConfig(pkg, { ...env, BYEOLHARU_STORE_MODE: "" })).toEqual({ mode: "off", key: "" });
  expect(playStoreConfig(pkg, env).mode).toBe("internal");
  expect(playStoreConfig(pkg, { ...env, BYEOLHARU_STORE_MODE: "restore" }).mode).toBe("restore");
  for (const override of [
    { BYEOLHARU_PLAY_SEQUENCE: "" },
    { BYEOLHARU_STORE_MODE: "public" },
    { BYEOLHARU_EFFECTS_PLAY_PUBLIC_KEY: "" },
    { BYEOLHARU_EFFECTS_PLAY_PUBLIC_KEY: "not-a-key" },
    { BYEOLHARU_ANDROID_QA: "1" },
    { BYEOLHARU_ANDROID_RELEASE: "0" },
  ])
    expect(() => playStoreConfig(pkg, { ...env, ...override })).toThrow();
  for (const name of [pkg + ".qa", "io.github.gyeongseokjeong.byeolharu.packagedgueststep9"]) {
    expect(() => playStoreConfig(name, env)).toThrow();
  }
});
it("only native verified or offline items can be applied, and only a current offer can be bought", () => {
  const view = effectAccess(snapshot, "meteor");
  expect(view.owned).toEqual(["basic", "petals", "aurora"]);
  expect(view.active.id).toBe("basic");
  expect(view.price("rain")).toBe("€1.49");
  expect(view.price("meteor")).toBe("");
  expect(effectAccess(snapshot, "aurora").active.id).toBe("aurora");
  expect(effectAccess({ ...snapshot, mode: "restore" }, "petals").price("rain")).toBe("");
  expect(effectAccess({ ...snapshot, mode: "restore" }, "petals").active.id).toBe("petals");
  expect(effectAccess({ ...snapshot, mode: "off" }, "petals").owned).toEqual(["basic"]);
});
it("reverts to basic on revocation, failed confirmation or an incomplete snapshot", () => {
  expect(effectAccess(undefined, "rain").active.id).toBe("basic");
  for (const state of ["invalid", "pending", "confirming", "unavailable", "disabled", "ready"] as const) {
    const view = effectAccess({ ...snapshot, items: { rain: { state, price: " " } } }, "rain");
    expect(view.active.id).toBe("basic");
    expect(view.owned).toEqual(["basic"]);
    expect(view.price("rain")).toBe("");
  }
});
