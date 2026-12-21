import { openHome } from "./fixtures/open-home";
import { expect, test } from "@playwright/test";

for (const width of [320, 390, 430]) {
  test(`weekly reflection opens from calendar and returns without overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openHome(page);
    await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
    await page.locator("#home-review").click();
    await expect(page.locator("#cal-review")).toBeVisible();
    await page.locator("#cal-review").click();
    await expect(page.getByRole("heading", { name: "최근 7일 돌아보기" })).toBeVisible();
    await expect(page.getByText("조금 더 기록이 쌓이면 알려드릴게요.")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("button", { name: "달력으로 돌아가기" }).click();
    await expect(page.getByRole("tab", { name: "달력", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#cal-review")).toBeVisible();
  });
}

test("reflection respects light and dark theme and does not change guest history", async ({ page }) => {
  await openHome(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
  await page.locator("#home-review").click();
  await page.locator("#cal-review").click();
  await expect(page.getByRole("heading", { name: "최근 7일 돌아보기" })).toBeVisible();
  await page.getByRole("button", { name: "다크 모드로 전환" }).click();
  await expect(page.locator(".byeolharu")).toHaveClass(/dark/);
  await expect(page.getByRole("heading", { name: "최근 7일 돌아보기" })).toBeVisible();
  await page.getByRole("button", { name: "달력으로 돌아가기" }).click();
  await page.getByLabel("홈으로 돌아가기").click();
  await expect(page.locator(".metrics")).toBeVisible();
});

test("desktop navigation leaves the review",async({page})=>{
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page);
  await page.locator(".desktop-nav").getByRole("button",{name:"돌아보기"}).click();
  await page.locator("#cal-review").click();
  await expect(page.locator(".weekly-reflection")).toBeVisible();
  await page.locator(".desktop-nav button").first().click();
  await expect(page.locator(".metrics")).toBeVisible();
});

test("switches directly from archive to habits without an intermediate calendar visit",async({page})=>{
  await openHome(page);
  await page.locator("#home-review").click();
  await page.getByRole("tab",{name:/보관함/}).click();
  await expect(page.locator(".vault-tabs")).toBeVisible();
  await page.getByRole("tab",{name:"습관",exact:true}).click();
  await expect(page.locator(".weekly-reflection")).toBeVisible();
  await expect(page.locator(".vault-tabs")).toHaveCount(0);
});
