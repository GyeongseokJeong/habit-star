// Run against a clean internal Release web bundle. No external calls, accounts or orders.
import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const fixture = process.argv[2] === "--fixture";
const mobile = fileURLToPath(new URL("../", import.meta.url));
if (fixture) {
  assert.equal(process.env.GITHUB_EVENT_NAME, "pull_request", "Fixture builds are isolated to PR jobs");
  const { publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  execFileSync(process.execPath, [resolve(mobile, "scripts/build-packaged-guest.mjs")], {
    stdio: "inherit",
    env: {
      ...process.env,
      BYEOLHARU_STORE_MODE: "internal",
      BYEOLHARU_PLAY_SEQUENCE: "1",
      PLAY_MAX_VERSION_CODE: String(
        JSON.parse(readFileSync(resolve(mobile, "release-version.json"), "utf8")).code,
      ),
      BYEOLHARU_EFFECTS_PLAY_PUBLIC_KEY: publicKey.export({ format: "der", type: "spki" }).toString("base64"),
    },
  });
}
const root = resolve((!fixture && process.argv[2]) || resolve(mobile, "www-packaged-guest"));
const js = readFileSync(resolve(root, "app.js"), "utf8");
assert.ok(js.includes("ByeolharuEffects"));
assert.doesNotMatch(js, /effect-trial-v1|qa-plan-switch-v1/);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
  for (const [width, colorScheme] of [
    [320, "light"],
    [412, "dark"],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height: 750 },
      colorScheme,
      isMobile: true,
      hasTouch: true,
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      const path = resolve(root, "." + (url.pathname === "/" ? "/index.html" : url.pathname));
      if (url.origin !== "http://127.0.0.1:8155" || !path.startsWith(root + sep)) return route.abort();
      return route.fulfill({ path });
    });
    await page.addInitScript(() => {
      window.androidBridge = { postMessage() {} };
      window.purchases = [];
      window.current = JSON.parse(sessionStorage.getItem("testInventory") || "null") || {
        mode: "internal",
        result: "complete",
        items: {
          rain: { state: "ready", price: "€1.09" },
          meteor: { state: "ready", price: "₩900" },
          petals: { state: "unavailable", price: "" },
          aurora: { state: "invalid", price: "" },
        },
      };
      window.Capacitor = {
        PluginHeaders: [
          { name: "ByeolharuEffects", methods: ["buy", "status"].map((name) => ({ name, rtype: "promise" })) },
        ],
        async nativePromise(plugin, method, args) {
          if (plugin !== "ByeolharuEffects") throw Error(plugin);
          if (method === "buy") window.purchases.push(args);
          return structuredClone(window.current);
        },
      };
    });
    await page.goto("http://127.0.0.1:8155");
    const tap = (name) => page.getByRole("button", { name, exact: true }).click();
    const open = () => tap("별빛 스토어 열기");
    const row = (name) => page.locator(".fx-row").filter({ hasText: name });
    const change = (options) =>
      page.evaluate((value) => {
        if (value.item) window.current.items.rain = value.item;
        window.current.result = value.result || "complete";
        if (value.mode) window.current.mode = value.mode;
        sessionStorage.setItem("testInventory", JSON.stringify(window.current));
        if (value.resume) window.dispatchEvent(new Event("byeolharu:native-resume"));
      }, options);
    await tap("별빛 사슴");
    await tap("별빛 사슴으로 시작하기");
    await page.locator(".constellation-first-choice").waitFor({ state: "detached" });
    await open();
    assert.equal(await page.locator("[data-qa-effects], [data-qa-plus]").count(), 0);
    assert.equal(await page.locator(".fx-list").getByText("900원", { exact: true }).count(), 0);
    await row("별꽃 개화").click();
    await page.getByRole("button", { name: "다시 확인하기" }).waitFor();
    await row("별빛 소나기").click();
    await change({ result: "cancelled" });
    await tap("별빛 소나기 · €1.09 구매하기");
    await page.getByText("구매를 취소했어요.").waitFor();
    await change({ result: "changed", item: { state: "ready", price: "€1.29" } });
    await tap("별빛 소나기 · €1.09 구매하기");
    await page.getByText(/가격이 변경됐어요/).waitFor();
    await change({ item: { state: "pending", price: "" } });
    await tap("별빛 소나기 · €1.29 구매하기");
    await page.getByText(/결제 승인 후 내 효과/).waitFor();
    assert.equal(await page.locator(".fx-checkout button").isDisabled(), true);
    assert.deepEqual(
      await page.evaluate(() => window.purchases),
      ["€1.09", "€1.09", "€1.29"].map((price) => ({ id: "rain", price })),
    );
    await change({ item: { state: "owned", price: "" }, resume: true });
    await row("별빛 소나기").getByText("보유 중").waitFor();
    assert.equal(await page.locator("#main .fx-sky").count(), 0);
    await tap("별빛 소나기 홈에 적용하기");
    await row("별빛 소나기").getByText("사용 중").waitFor();
    assert.equal(await page.locator("dialog.insights").evaluate((el) => el.scrollWidth <= el.clientWidth), true);
    await page.reload();
    await page.locator("#main .starlit-card .fx-sky[data-effect=rain]").waitFor();
    await open();
    await tap("내 효과 보기");
    await tap("효과 구매 복원");
    // The missing product and the invalid receipt prevent an all-clear message.
    await page.getByText(/일부 상품을 확인하지 못했어요/).waitFor();
    await tap("닫기");
    await change({ item: { state: "ready", price: "€1.29" }, resume: true });
    await row("기본 별빛").getByText("사용 중").waitFor();
    assert.equal(await page.locator("#main .fx-sky").count(), 0);
    await page.getByRole("tab", { name: "플러스" }).click();
    assert.equal(await page.getByRole("button", { name: "플러스 출시 준비 중" }).isDisabled(), true);
    assert.deepEqual(errors, []);
    console.log("PASS: Release effects with simulated Play responses", width, colorScheme);
    await page.close();
  }
} finally {
  await browser.close();
}
