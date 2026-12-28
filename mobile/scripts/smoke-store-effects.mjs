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
  const tab = (name) => page.getByRole("tab", { name, exact: true });
  const sheet = page.locator(".fx-sheet");
  const status = page.locator(".fx-heading [role=status]");
  const selectedVisible = async () => {
    const visible = await page.locator('.fx-products [aria-pressed="true"]').evaluate((el) => {
      const row = el.getBoundingClientRect();
      const list = el.closest(".fx-products").getBoundingClientRect();
      const footer = document.querySelector(".fx-products + .fx-footer").getBoundingClientRect();
      const preview = document.querySelector(".fx-preview").getBoundingClientRect();
      return preview.top >= 0 && row.top >= list.top - 1 && row.bottom <= list.bottom + 1 &&
        row.bottom <= footer.top + 1 && footer.bottom <= innerHeight + 1;
    });
    assert.ok(visible, "selected effect should remain between preview and checkout");
  };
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
    await page.waitForFunction(() => {
      const icons = [...document.querySelectorAll(".fx-icon")];
      return icons.length === 5 && icons.every((el) => el.getContext("2d").getImageData(8, 8, 1, 1).data[3]);
    });
    await page.setViewportSize({ width: 360, height: 640 });
    await page.locator(".fx-row").filter({ hasText: "오로라 물결" }).click();
    await selectedVisible();
    let previous = null;
    for (const [id, name] of [
      ["rain", "별빛 소나기"],
      ["meteor", "유성우"],
      ["petals", "별꽃 개화"],
      ["aurora", "오로라 물결"],
    ]) {
      await page.locator(".fx-row").filter({ hasText: name }).click();
      await selectedVisible();
      assert.doesNotMatch(await status.textContent(), /사용 중|보유 중/);
      const example = page.locator(".fx-check");
      await example.click();
      const first = await example.locator(".fx-spray").elementHandle();
      await example.click();
      await page.waitForFunction((el) => !el.isConnected, first);
      await example.locator(".fx-spray").waitFor();
      assert.equal(await example.locator(".fx-spray").count(), 1);
      await button(name + " 홈에서 체험").click();
      await button("간편").click();
      await button("물 한 잔 마시기 체험").click();
      await sheet.locator(".fx-spray").waitFor();
      await button("다시 체험").click();
      assert.equal(await sheet.locator(".fx-spray").count(), 0);
      assert.equal(await sheet.locator(".fx-check").count(), 6);
      await button(name + " · 900원 구매 체험").click();
      await button(name + " 홈에 적용하기").waitFor();
      assert.equal(await page.locator("#main .daily-check").count(), 0);
      assert.equal(await applied.evaluateAll((nodes) => nodes[0]?.dataset.effect ?? null), previous);
      await button("닫기").click();
      await sheet.waitFor({ state: "detached" });
      await page.locator(".fx-row").filter({ hasText: name }).filter({ hasText: "보유 중" }).waitFor();
      assert.match(await status.textContent(), /보유 중/);
      await selectedVisible();
      await button(name + " 홈에 적용하기").click();
      await status.getByText("사용 중").waitFor();
      await selectedVisible();
      await button("뒤로 가기").click();
      assert.equal(await applied.getAttribute("data-effect"), id);
      previous = id;
      await open();
    }
    await page.setViewportSize({ width: 360, height: 790 });
    for (const category of ["컬렉션", "테마"]) {
      await tab(category).click();
      const panel = page.getByRole("tabpanel", { name: category });
      await panel.getByText(category + " 상품을 준비하고 있어요").waitFor();
      assert.equal(await panel.getByRole("button").count(), 0);
      assert.equal(await panel.locator(".fx-checkout, .store-footer, details").count(), 0);
    }
    await tab("효과").click();
    await page.locator(".fx-row").filter({ hasText: "오로라 물결" }).filter({ hasText: "사용 중" }).waitFor();
    assert.equal(await page.locator(".fx-row").count(), 5);
    assert.equal(await page.locator(".fx-row").filter({ hasText: "보유 중" }).count(), 3);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page
      .locator(".fx-footer")
      .getByText(/애니메이션이 꺼져 있어요/)
      .waitFor();
    assert.equal(await page.locator(".fx-check").isDisabled(), true);
    assert.equal(await page.locator(".fx-spray").count(), 0);
    await button("내 효과 보기").click();
    await sheet.locator(".fx-row").filter({ hasText: "기본 별빛" }).click();
    await button("기본 별빛 홈에서 체험").click();
    await button("기본 별빛 홈에 적용하기").click();
    await sheet.waitFor({ state: "detached" });
    assert.equal(await applied.count(), 0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await tab("플러스").click();
    // Use the packaged test-only controls without granting or switching a collection.
    await page.getByText(/^테스트 설정/).click();
    await page.getByText("스테이지 상승 체험", {exact:true}).click();
    const trial = page.locator("[data-qa-stage]");
    await trial.getByRole("button", { name: "은하 고래" }).click();
    await trial.locator(".whale-core").waitFor({state:"attached"});
    await trial.getByRole("button", { name: /6단계 축하 보기/ }).click();
    const card = page.locator("dialog.stage-rise[data-collection=whale]");
    await card.locator(".rise-skip").click();
    await card.getByRole("button", {name:"체험으로 돌아가기"}).click();
    await trial.getByRole("button", {name:"3단계", exact:true}).click();
    await trial.getByRole("button", {name:/3단계 축하 보기/}).click();
    await card.getByRole("button", {name:"계속하기"}).click();
    await page.getByText(/^테스트 설정/).click();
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
    console.log("PASS: four QA effects, purchase before apply, default, session reset and Plus contrast");
  } finally {
    await page.close();
  }
}
