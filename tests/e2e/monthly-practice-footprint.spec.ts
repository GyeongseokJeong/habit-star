import { openRecap } from "./fixtures/open-recap";
import { openHome } from "./fixtures/open-home";
import { expect, test } from "@playwright/test";

test.use({ timezoneId: "Asia/Seoul" });

const longTitle = "잠들기 전에 나를 위해 읽는 마음에 남는 책 20분";

async function seedMonth(page: import("@playwright/test").Page) {
  await page.clock.setFixedTime(new Date("2026-11-28T12:00:00+09:00"));
  await page.addInitScript((title) => {
    const habit = (id: string, name: string, icon: string, rating = 5) => ({
      id, title: name, icon, timeGroup: "morning", alarmEnabled: false,
      completed: true, rating, memo: "",
    });
    const reading = habit("a-read", title, "📖");
    const water = habit("b-water", "물 마시기", "💧", 0);
    const walk = habit("c-walk", "산책 10분", "🚶");
    const stretch = habit("d-stretch", "스트레칭", "🌱");
    localStorage.setItem("byeolharu_v1_day", "2026-11-28");
    localStorage.setItem("byeolharu_v1_habits", JSON.stringify([reading, water, walk, stretch]));
    localStorage.setItem("byeolharu_v1_history", JSON.stringify({
      "2026-10-31": [habit("retired", "지난달의 습관", "⭐")],
      "2026-11-01": [{ ...reading, title: "독서" }, water],
      "2026-11-15": [reading, walk],
      "2026-11-29": [reading, water, walk, stretch],
    }));
  }, longTitle);
  await openHome(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
}

for (const width of [320, 390, 430]) {
  for (const theme of ["light", "dark"] as const) {
    test(`monthly footprint stays embedded and readable at ${width}px in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.addInitScript(mode => localStorage.setItem("byeolharu_v3_theme_mode", mode), theme);
      await seedMonth(page);
      await expect(page.locator(".byeolharu")).toHaveClass(new RegExp(`(?:^| )${theme}(?: |$)`));
      await page.locator("#home-review").click();
  await page.locator("#tab-matrix").click();
      await openRecap(page);
      const matrix = page.locator(".matrix-panel.expanded");
      const footprint = page.getByRole("region", { name: "11월의 발자취" });
      await expect(footprint).toContainText("총 8회 실천");
      const rows = footprint.getByRole("listitem");
      await expect(rows).toHaveCount(4);
      await expect(rows.nth(0)).toContainText(longTitle);
      await expect(rows.nth(0)).toContainText("3회");
      await expect(rows.nth(1)).toContainText("물 마시기");
      await expect(rows.nth(1)).toContainText("2회");
      await expect(rows.nth(2)).toContainText("산책 10분");
      await expect(rows.nth(2)).toContainText("2회");
      await expect(rows.nth(3)).toContainText("스트레칭1/1회 100%");
      await expect(footprint.getByRole("button")).toHaveCount(5);
      await expect(matrix.locator(".calendar-summary > div").first()).toContainText("3일");
      await expect(matrix.locator(".calendar-summary")).not.toContainText("별점");
      await expect(page.locator(".cal-recap[open] .monthly-footprint")).toHaveCount(1);
      const weekly = page.locator("#cal-review");
      const bounds = await footprint.boundingBox();
      expect(bounds!.height).toBeLessThanOrEqual(400); // All four rows and rates are now in the expanded panel.
      expect((await weekly.boundingBox())!.y).toBeLessThan(bounds!.y);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await footprint.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      for (const row of await rows.all()) {
        const [name, count] = await Promise.all([
          row.locator(".monthly-footprint-name").boundingBox(),
          row.locator(".monthly-footprint-count").boundingBox(),
        ]);
        expect(name!.x + name!.width).toBeLessThanOrEqual(count!.x);
      }
      // The existing weekly action and back path remain intact.
      await weekly.click();
      await expect(page.locator(".weekly-reflection")).toBeVisible();
      await page.locator("#tab-matrix").click();
      await expect(footprint).toBeVisible();
    });
  }
}

test("selected month updates inline, preserves archived history, and does not show a future recap", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedMonth(page);
  await page.locator("#home-review").click();
  await page.locator("#tab-matrix").click();
  await openRecap(page);
  await expect(page.getByRole("region", { name: "11월의 발자취" })).toContainText("총 8회 실천");
  async function changeMonth(direction: "이전 달" | "다음 달", month: number) {
    // Observe the first commit, not just the state after a delayed close.
    const transition = await page.locator(".cal-month h3").evaluateHandle((heading) => {
      const state = { open: null as boolean | null };
      const observer = new MutationObserver(() => {
        observer.disconnect();
        state.open = !!document.querySelector(".cal-recap[open]");
      });
      observer.observe(heading, { childList: true, subtree: true, characterData: true });
      return state;
    });
    await page.getByRole("button", { name: direction }).click();
    await expect(page.locator(".cal-month h3")).toHaveText(`2026년 ${month}월`);
    expect(await transition.evaluate((state) => state.open)).toBe(false);
    await transition.dispose();
    await expect(page.locator(".cal-recap")).toHaveCount(0);
    await openRecap(page);
  }
  await changeMonth("이전 달", 10);
  const october = page.getByRole("region", { name: "10월의 발자취" });
  await expect(october).toContainText("총 1회 실천");
  await expect(october.getByRole("listitem")).toContainText("지난달의 습관");
  await expect(october.locator(".monthly-footprint-other")).toHaveCount(0);
  await changeMonth("이전 달", 9);
  await expect(page.getByRole("region", { name: "9월의 발자취" })).toContainText("총 0회 실천");
  await expect(page.getByRole("region", { name: "9월의 발자취" })).toContainText("아직 실천 기록이 없어요.");
  await changeMonth("다음 달", 10);
  await expect(october).toContainText("총 1회 실천");
  await changeMonth("다음 달", 11);
  await expect(page.getByRole("region", { name: "11월의 발자취" })).toContainText("총 8회 실천");
  await expect(page.getByRole("button", { name: "다음 달" })).toBeDisabled();
  await expect(page.locator(".weekday span").first()).toHaveText("월");
  await expect(page.locator(".days > span")).toHaveCount(6);
  await page.getByRole("button", { name: "이전 달" }).click();
  await page.getByRole("button", { name: "이번 달로" }).click();
  await expect(page.locator(".cal-month")).toContainText("2026년 11월");
  await expect(page.locator("#cal-review")).toBeVisible();
});

test("long title and enlarged text do not overlap counts or overflow the calendar", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await seedMonth(page);
  await page.locator("#home-review").click();
  await page.locator("#tab-matrix").click();
  await openRecap(page);
  const footprint = page.getByRole("region", { name: "11월의 발자취" });
  await expect(footprint).toBeVisible();
  // Exercise enlarged text in the new read-only section, independent of the
  // existing calendar controls' own responsive layout.
  await footprint.evaluate(el => {
    for (const item of el.querySelectorAll<HTMLElement>("h4, span, p, li")) {
      item.style.fontSize = `${parseFloat(getComputedStyle(item).fontSize) * 2}px`;
    }
  });
  expect(await footprint.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  const name = await footprint.locator(".monthly-footprint-name").first().boundingBox();
  const count = await footprint.locator(".monthly-footprint-count").first().boundingBox();
  const emoji = await footprint.locator(".monthly-footprint-emoji").first().boundingBox();
  expect(emoji!.x + emoji!.width).toBeLessThanOrEqual(name!.x);
  expect(name!.x + name!.width).toBeLessThanOrEqual(count!.x);
  await expect(footprint.getByText(longTitle)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
