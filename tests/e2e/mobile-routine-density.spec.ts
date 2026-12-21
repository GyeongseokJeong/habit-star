import { previousInstall } from "./fixtures/previous-install";
import { expect, test } from "@playwright/test";

for (const width of [320, 390, 430]) {
  for (const theme of ["light", "dark"] as const) {
    test(`V3.1 normal mobile spacing ${width}px / ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await previousInstall(page);
      await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
      if (theme === "dark") {
        const toggle = page.getByRole("button", { name: "다크 모드로 전환" });
        if (await toggle.isVisible()) await toggle.click();
      }
      await page.getByRole("tab", { name: "전체", exact: true }).click();
      const root = page.locator(".byeolharu");
      await expect(root).not.toHaveClass(/compact-view/);
      await expect(page.locator(".dashboard-layout")).toHaveCSS("margin-top", "12px");
      await expect(page.locator(".routine-heading")).toHaveCSS("margin-bottom", "6px");
      await expect(page.locator(".home-routine-bar + #routine-panel")).toHaveCSS("margin-top", "8px");
      await expect(page.locator(".normal-habit-list")).toHaveCSS("row-gap", "8px");
      await expect(page.locator(".normal-pending-list")).toHaveCSS("row-gap", "8px");
      await expect(page.locator(".normal-pending-list")).toHaveCSS("column-gap", "8px");

      const star = page.locator(".normal-pending-list .habit-card .daily-check").first();
      await expect(star).toBeVisible();
      const starBox = await star.boundingBox();
      expect(starBox).not.toBeNull();
      expect(starBox!.width).toBeGreaterThanOrEqual(44);
      expect(starBox!.height).toBeGreaterThanOrEqual(44);
      const detail = page.locator(".normal-pending-list .habit-card .card-content").first();
      const detailBox = await detail.boundingBox();
      expect(detailBox).not.toBeNull();
      expect(detailBox!.width).toBeGreaterThanOrEqual(44);
      expect(detailBox!.height).toBeGreaterThanOrEqual(44);
      await expect(page.locator(".closing-landscape")).toHaveCSS("height", "122px");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }
}

test("V3.1 compact view spacing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => localStorage.setItem("byeolharu_compact_view_v1", "1"));
  await previousInstall(page);
  await expect(page.locator(".compact-habit-list")).toBeVisible();
  await expect(page.locator(".byeolharu")).toHaveClass(/compact-view/);
  await expect(page.locator(".dashboard-layout")).toHaveCSS("margin-top", "6px");
  await expect(page.locator(".routine-heading")).toHaveCSS("margin-bottom", "3px");
  await expect(page.locator(".compact-habit-list")).toHaveCSS("row-gap", "6px");
  await expect(page.locator(".home-routine-bar + #routine-panel")).toHaveCSS("margin-top", "8px");
  await expect(page.locator(".closing-footer")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("B4.4 changes no desktop spacing", async ({ page }) => {
  await page.setViewportSize({ width: 1365, height: 900 });
  await previousInstall(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
  // Explicitly select the ordinary list: auto-selected completed time tabs use an intentional 8px gap.
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await expect(page.locator(".routine-completion-card")).toHaveCount(0);
  await expect(page.locator(".dashboard-layout")).toHaveCSS("margin-top", "28px");
  await expect(page.locator(".routine-heading")).toHaveCSS("margin-bottom", "16px");
  await expect(page.locator(".home-routine-bar + #routine-panel")).toHaveCSS("margin-top", "16px");
  await expect(page.locator(".normal-habit-list")).toHaveCSS("row-gap", "12px");
});
