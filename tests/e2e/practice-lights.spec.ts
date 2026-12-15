import { previousInstall } from "./fixtures/previous-install";
import { expect, test } from "@playwright/test";
import { seedConstellationPoints } from "./fixtures/constellation-points";

test.use({ timezoneId: "Asia/Seoul" });

for (const compact of [false, true]) {
  test(`home pulse is bound to successful checks and aligned with the artwork, compact=${compact}`, async ({ page }) => {
    await page.setViewportSize({ width: compact ? 320 : 390, height: 920 });
    await page.clock.setFixedTime(new Date("2026-12-15T21:00:00+09:00"));
    if (compact) await page.addInitScript(() => localStorage.setItem("byeolharu_compact_view_v1", "1"));
    await previousInstall(page);
    await expect(page.locator(".practice-lights g")).toHaveCount(3);
    await seedConstellationPoints(page, 55);
    await page.getByRole("tab", {name: "전체", exact: true}).click();
    const sky = page.locator(".practice-lights");
    await expect(sky.locator("g")).toHaveCount(6);
    const alignment = await sky.evaluate((el, compact) => {
      const box = el.getBoundingClientRect();
      const scale = Math.min(box.width / 1950, box.height / 850);
      const x = el.querySelector("g")!.getScreenCTM()!.e;
      const origin = compact ? box.right - 1950 * scale : box.left + (box.width - 1950 * scale) / 2;
      return Math.abs(x - (origin + scale * 1488));
    }, compact);
    expect(alignment).toBeLessThan(1);
    // Hold the real browser animation at its first frame, so the test has
    // no dependency on runner speed when checking the overlap guard.
    await page.evaluate(() => {
      const original = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        const a = original.apply(this, args);
        const root = document.documentElement;
        if (this.closest(".check-sparkles")) {
          root.dataset.twinkles = String(1 + Number(root.dataset.twinkles ?? 0));
        }
        if (this.closest(".practice-lights")) {
          root.dataset.started = String(1 + Number(root.dataset.started ?? 0));
          a.playbackRate = 0;
        }
        return a;
      };
    });
    const calls = () => page.evaluate(() => Number(document.documentElement.dataset.started ?? 0));
    const twinkles = () => page.evaluate(() => Number(document.documentElement.dataset.twinkles ?? 0));
    const first = page.locator(".daily-check[aria-pressed=false]").first();
    expect(await calls()).toBe(0);
    await first.click();
    await expect.poll(calls).toBe(6);
    await expect.poll(twinkles).toBe(3);
    const peak = await sky.locator("g").first().evaluate(el =>
      (el.getAnimations()[0].effect as KeyframeEffect).getKeyframes()[1].opacity,
    );
    expect(Number(peak)).toBeCloseTo(0.98);
    const undo = page.getByRole("button", { name: "실행 취소" });
    // Wait for the row to actually move before undo and recheck. A pending
    // row still guards against duplicate pointer taps during the transition.
    const folded = page.getByRole("button", { name: "완료한 습관 2개" });
    await expect(folded).toBeVisible();
    await undo.click();
    await expect(first).toBeVisible();
    await first.click();
    await expect(folded).toBeVisible();
    await undo.click();
    expect(await calls()).toBe(6);
    expect(await twinkles()).toBe(6);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await sky.evaluate(el => el.getAnimations({subtree:true}).forEach(a => a.cancel()));
    await expect(sky).toBeHidden();
    await expect(first).toBeVisible();
    await first.click();
    await expect(folded).toBeVisible();
    await expect(undo).toBeVisible();
    expect(await calls()).toBe(6);
    expect(await twinkles()).toBe(6);
  });
}
