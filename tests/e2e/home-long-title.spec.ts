import { expect, test } from "@playwright/test";
import { openHome } from "./fixtures/open-home";

for (const compact of [false, true]) {
  test(`long habit names keep the check reachable in ${compact ? "compact" : "normal"} view`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    if (compact) await page.addInitScript(() => localStorage.setItem("byeolharu_compact_view_v1", "1"));
    await openHome(page);
    await page.getByRole("tab", { name: "전체", exact: true }).click();
    await page.getByRole("button", { name: "독서 20분", exact: true }).click();
    const name = "아침독서".repeat(20);
    const editor = page.getByRole("dialog");
    await editor.getByPlaceholder("예: 하루 10분 책 읽기").fill(name);
    await editor.getByRole("button", { name: "새 습관 추가하기" }).click();
    const card = page.locator("[data-habit-id]").filter({ hasText: name });
    const check = card.locator(".daily-check");
    await expect(check).toHaveAccessibleName(name + " 실천하기");
    const rect = (await check.boundingBox())!;
    expect(rect.width).toBeGreaterThanOrEqual(44);
    expect(rect.x + rect.width).toBeLessThanOrEqual(320);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    if (compact) {
      const lines = await card.locator(".compact-habit-title").evaluate(
        el => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight),
      );
      expect(lines).toBeCloseTo(2, 1);
    }
    await check.click();
    await expect(page.locator(".home-undo")).toBeVisible();
  });
}
