import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  watchPlayResume,
  access,
  activeCount,
  atCapacity,
  storeAccess,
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
it("allows the fifth active habit and blocks only new registrations from the sixth", () => {
  const daily = Array.from({ length: 6 }, (_, i) => ({ id: String(i) }));
  for (const count of [0, 3, 4, 5, 6]) {
    const active = daily.slice(0, count);
    expect(atCapacity(access(free).limited, active, [])).toBe(count >= 5);
    expect(atCapacity(false, active, [])).toBe(false);
    expect(atCapacity(storeAccess(free).limited, active, [])).toBe(false);
  }
});
it("shares five slots across schedules and frees a slot when an active ID is removed", () => {
  const daily = [{ id: "a" }, { id: "b" }, { id: "c" }];
  const weekly = [{ habit: "c" }, { habit: "goal" }, { habit: "limit" }];
  expect(activeCount(daily, weekly)).toBe(5);
  expect(atCapacity(true, daily, weekly)).toBe(true);
  expect(atCapacity(true, daily, weekly.slice(0, 2))).toBe(false);
  expect(atCapacity(true, daily.slice(1), weekly)).toBe(false);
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
