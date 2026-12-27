import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  watchPlayResume,
  access,
  atCapacity,
  type PlayReceipt,
} from "@/lib/insights/plus";
const start = Date.parse("2027-02-01T00:00:00Z");
const free: PlayReceipt = {
  start,
  installed: start,
  state: "ready",
  owned: false,
  price: "₩3,900",
};
it("preserves existing memberships and guests independently", () => {
  expect(access({ ...free, installed: start - 1 })).toMatchObject({
    legacy: true,
    paid: false,
    limited: false,
  });
  expect(access(free, "2026-12-01").legacy).toBe(true);
  expect(access({ ...free, installed: start - 1 }, "2027-02-02").limited).toBe(
    true,
  );
  expect(access(free).limited).toBe(true);
  for (const r of [undefined, { ...free, start: 0 }, { ...free, installed: 0 }])
    expect(access(r).limited).toBe(false);
});
it("requires verified ownership or unexpired offline verification", () => {
  for (const state of [
    "cancelled",
    "disabled",
    "pending",
    "invalid",
    "ready",
  ] as const)
    expect(access({ ...free, state, owned: true }).paid).toBe(false);
  for (const state of ["owned", "unavailable"] as const)
    expect(access({ ...free, state, owned: true })).toMatchObject({
      paid: true,
      limited: false,
      canBuy: false,
    });
  expect(access({ ...free, state: "unavailable" }).paid).toBe(false);
  expect(access({ ...free, price: "" }).canBuy).toBe(false);
});
it("counts active IDs once across rule changes", () => {
  const daily = Array.from({ length: 6 }, (_, i) => ({ id: String(i) }));
  expect(atCapacity(true, daily, [{ habit: "1" }])).toBe(false);
  expect(atCapacity(true, daily, [{ habit: "7" }])).toBe(true);
  expect(atCapacity(false, daily, [{ habit: "7" }])).toBe(false);
});
it("keeps verification and acknowledgement native and disallows consuming the purchase", () => {
  const java = readFileSync(
    "mobile/native/ByeolharuPlusPlugin.java.template",
    "utf8",
  );
  expect(java).toContain('pkg.equals("app.byeolharu.android")');
  expect(java).toMatch(/PURCHASED \|\| !valid\(p\)[\s\S]*?acknowledgePurchase/);
  expect(java).toContain("verifier.verify");
  expect(java).not.toMatch(/consumeAsync|out.put\(.*[Tt]oken/);
});

it("refreshes Play on native resume without a WebView visibility transition and unsubscribes", () => {
  const host = new EventTarget();
  let count = 0;
  const stop = watchPlayResume(host, () => {
    count++;
  });
  host.dispatchEvent(new Event("byeolharu:native-resume"));
  stop();
  host.dispatchEvent(new Event("byeolharu:native-resume"));
  expect(count).toBe(1);
});
