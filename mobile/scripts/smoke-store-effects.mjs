import assert from "node:assert/strict";

// Isolated packaged Debug UI. Emulate Capacitor platform detection only.
// No native plugin, real account, billing or external network.
export async function assertStoreEffects(browser, origin) {
  const page = await browser.newPage({
    viewport: { width: 360, height: 790 },
    colorScheme: "dark",
    isMobile: true,
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const open = () => button("별빛 스토어 열기").click();
  const sheet = page.locator(".fx-sheet");
  const applied = page.locator("#main .starlit-card .fx-sky");
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(8000);
  try {
    await page.route("**/*", (route) =>
      route.request().url().startsWith(origin) ? route.continue() : route.abort(),
    );
    await page.addInitScript(() => {
      window.androidBridge = { postMessage() {} };
    });
    await page.goto(origin);
    await button("별빛 사슴").click();
    await button("별빛 사슴으로 시작하기").click();
    await open();
    for (const [id, name] of [
      ["rain", "별빛 비"],
      ["meteor", "유성우"],
      ["petals", "꽃잎 바람"],
      ["aurora", "오로라 물결"],
    ]) {
      await page.locator(".fx-row").filter({ hasText: name }).click();
      await button("풍성하게").click();
      await button("내 홈에서 미리보기").click();
      await sheet.locator(".fx-check").click();
      await button("900원 구매 체험 · 결제 없음").click();
      await button("홈에 적용하기").waitFor();
      assert.equal(await page.locator('#main .fx-sky[data-effect="' + id + '"]').count(), 0);
      await button("홈에 적용하기").click();
      await sheet.waitFor({ state: "detached" });
      await button("뒤로 가기").click();
      assert.equal(await applied.getAttribute("data-effect"), id);
      assert.equal(await applied.getAttribute("data-strength"), "풍성하게");
      await open();
    }
    await button("내 효과 보기").click();
    await sheet.locator(".fx-row").filter({ hasText: "기본 별빛" }).click();
    await button("내 홈에서 미리보기").click();
    await button("홈에 적용하기").click();
    assert.equal(await applied.count(), 0);
    await button("플러스").click();
    const cta = page.locator(".store-footer .in-cta");
    assert.equal(
      await cta.evaluate((el) => {
        const style = getComputedStyle(el);
        const luminance = (rgb) =>
          rgb
            .match(/\d+/g)
            .slice(0, 3)
            .map((n) => n / 255)
            .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
            .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0.05);
        const ratio = luminance(style.color) / luminance(style.backgroundColor);
        return Math.max(ratio, 1 / ratio) >= 4.5;
      }),
      true,
      "Plus QA checkout must have readable text",
    );
    await page.reload();
    await open();
    await button("내 효과 보기").click();
    await sheet.waitFor();
    assert.equal(await sheet.locator(".fx-row").count(), 1);
    assert.deepEqual(errors, []);
    console.log(
      "PASS: four QA effects, purchase before apply, default, session reset and Plus contrast",
    );
  } finally {
    await page.close();
  }
}
