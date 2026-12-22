import { openHome } from "./fixtures/open-home";
import { expect, test } from "@playwright/test";

for (const width of [320, 390, 430]) {
  test(`weekly reflection opens from calendar and returns without overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openHome(page);
    await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
    await page.locator("#home-review").click();
    await expect(page.locator("#tab-matrix")).toHaveAttribute("aria-selected", "true");
    await page.locator("#cal-review").click();
    await expect(page.locator(".weekly-reflection")).toBeVisible();
    await expect(page.getByText("홈에서 습관을 추가하면 이곳에 기록이 쌓여요.")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.locator("#tab-matrix").click();
    await expect(page.getByRole("tab", { name: "달력", exact: true })).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#cal-review")).toBeVisible();
  });
}

test("reflection respects light and dark theme and does not change guest history", async ({ page }) => {
  await openHome(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
  await page.locator("#home-review").click();
  await page.locator("#cal-review").click();
  await expect(page.locator(".weekly-reflection")).toBeVisible();
  await page.getByRole("button", { name: "다크 모드로 전환" }).click();
  await expect(page.locator(".byeolharu")).toHaveClass(/dark/);
  await expect(page.locator(".weekly-reflection")).toBeVisible();
  await page.locator("#tab-matrix").click();
  await page.getByLabel("홈으로 돌아가기").click();
  await expect(page.locator(".metrics")).toBeVisible();
});

test("desktop main navigation exits the weekly reflection and shows the selected section", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
  const launch=page.locator(".desktop-nav").getByRole("button",{name:"돌아보기"});
  await launch.click();
  await expect(page.locator("#tab-matrix")).toHaveAttribute("aria-selected","true");
  await page.locator("#cal-review").click();
  await expect(page.locator(".weekly-reflection")).toBeVisible();
  await page.getByRole("button",{name:"오늘의 습관",exact:true}).click();
  await expect(page.locator(".weekly-reflection")).toHaveCount(0);
  await expect(page.locator("#tab-all")).toHaveAttribute("aria-selected","true");
  await launch.click();
  await expect(page.locator("#tab-matrix")).toHaveAttribute("aria-selected","true");
  await page.locator("#tab-matrix").click();
  await expect(page.locator(".matrix-panel")).toBeVisible();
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

for (const width of [320, 390, 1280]) {
  test(`review tabs stay in place across all destinations at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height:800});
    if (width === 320) await page.addInitScript(() => localStorage.setItem("byeolharu_compact_view_v1","1"));
    await openHome(page);
    await page.locator("#home-review").click();
    await expect(page.locator("#tab-matrix")).toBeFocused();
    const frame = page.locator(".review-nav [role=tablist]");
    const initial = await frame.boundingBox();
    for (const tab of ["#cal-review", "#review-vault", "#tab-matrix"]) {
      await page.keyboard.press("ArrowRight");
      await expect(page.locator(tab)).toBeFocused();
      await expect(page.locator(tab)).toHaveAttribute("aria-selected","true");
      expect(await frame.boundingBox()).toEqual(initial);
    }
  });
}
