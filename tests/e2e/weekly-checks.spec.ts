import { previousInstall } from "./fixtures/previous-install";
import { expect, test, type Page } from "@playwright/test";
import { openHome } from "./fixtures/open-home";

test.use({ timezoneId: "Asia/Seoul" });

async function addGoal(page: Page, name: string, multiple = false) {
  await page.locator(".add-button").click();
  const form = page.getByRole("dialog");
  await form.getByPlaceholder("예: 하루 10분 책 읽기").fill(name);
  await form.getByRole("button", { name: "주간 목표", exact: true }).click();
  await form.getByLabel("주간 횟수").fill(multiple ? "1" : "3");
  if (multiple) await form.getByLabel("하루 한 번만 인정").uncheck();
  await form.getByRole("button", { name: "새 습관 추가하기" }).click();
  await expect(form).toHaveCount(0);
}

for (const compact of [false, true]) {
  test(`only today's once-per-day goals fold independently, compact=${compact}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: compact ? 320 : 390, height: 780 });
    await page.clock.setFixedTime(new Date("2026-12-15T22:00:00+09:00"));
    if (compact)
      await page.addInitScript(() =>
        localStorage.setItem("byeolharu_compact_view_v1", "1"),
      );
    await previousInstall(page);
    if (!compact)
      await page.getByRole("button", { name: "다크 모드로 전환" }).click();
    await addGoal(page, "근력 운동");
    await addGoal(page, "점심 산책");
    await addGoal(page, "물 마시기", true);
    const week = page.locator("#weekly-habits");
    const check = (name: string) =>
      week.locator(".wh-card").filter({ hasText: name }).locator(".wh-action");
    const fold = week.locator(".wh-today-toggle");
    const undo = page.getByRole("button", { name: "실행 취소" });
    const daily = page
      .locator(".completion-metric,.compact-metrics > span:first-child")
      .first();
    const baseline = (await daily.textContent())!;
    await check("근력 운동").click();
    await expect(fold).toHaveText("오늘 실천한 습관 1개");
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await expect(check("근력 운동")).toHaveCount(0);
    await check("점심 산책").focus();
    await page.keyboard.press("Space");
    await expect(fold).toContainText("오늘 실천한 습관 2개");
    await expect(fold).toBeFocused();
    await expect(week.locator(".wh-card")).toHaveCount(1);
    await undo.click();
    await expect(fold).toHaveText("오늘 실천한 습관 1개");
    await expect(check("점심 산책")).toHaveAttribute("aria-pressed", "false");
    await check("점심 산책").click();
    await expect(fold).toHaveText("오늘 실천한 습관 2개");
    await check("물 마시기").click();
    await expect(week).toContainText("목표 달성");
    const achieved = week.locator(".wh-achieved-toggle");
    await expect(achieved).toHaveText("이번 주 달성 1개");
    await expect(fold).toHaveText("오늘 실천한 습관 2개");
    await expect(week.locator(".wh-detail-arrow, .completed-preview")).toHaveCount(0);
    const groups = page.locator(".done-toggle");
    await expect(groups).toHaveCount(3);
    const sizes = await groups.evaluateAll(buttons => buttons.map(button => {
      const { width, height } = button.getBoundingClientRect();
      return [width, height];
    }));
    expect(sizes).toEqual(Array(3).fill([sizes[0][0], 48]));
    await achieved.click();
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await expect(groups.first()).toHaveAttribute("aria-expanded", "false");
    await expect(check("물 마시기")).toHaveCount(0);
    await expect(week.locator(".wh-finished")).toHaveCount(1);
    await week.locator(".wh-name").filter({ hasText: "물 마시기" }).click();
    await page.getByRole("button",{name:"오늘 기록 수정"}).click();
    const detail = page.getByRole("dialog");
    await expect(detail.getByRole("button", { name: "기록 늘리기" })).toBeDisabled();
    await expect(detail.getByRole("button", { name: "기록 줄이기" })).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(detail).toHaveCount(0);
    await page.getByLabel("뒤로 가기").click();
    await expect(achieved).toHaveAttribute("aria-expanded","false");
    await expect(daily).toHaveText(baseline);
    await page.reload();
    await page.getByRole("tab", { name: "전체", exact: true }).click();
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await fold.click();
    await expect(check("근력 운동")).toHaveAttribute("aria-pressed", "true");
    await check("근력 운동").click();
    await expect(fold).toHaveText("오늘 실천한 습관 1개");
    await expect(fold).toHaveAttribute("aria-expanded", "true");
    await fold.click();
    await expect(check("근력 운동")).toHaveAttribute("aria-pressed", "false");
    await undo.click();
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await page.clock.setFixedTime(new Date("2026-12-16T04:59:59+09:00"));
    await page.reload();
    await page.getByRole("tab", { name: "전체", exact: true }).click();
    await expect(fold).toBeVisible();
    await page.clock.setFixedTime(new Date("2026-12-16T05:00:00+09:00"));
    await page.reload();
    await page.getByRole("tab", { name: "전체", exact: true }).click();
    await expect(fold).toHaveCount(0);
    await expect(check("점심 산책")).toHaveAttribute("aria-pressed", "false");
    await expect(achieved).toHaveText("이번 주 달성 1개");
    await achieved.click();
    await expect(week.locator('[data-status="achieved"]')).toHaveCount(1);
    await expect(check("물 마시기")).toHaveCount(0);
    await expect(undo).toHaveCount(0);
    expect(await week.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(
      true,
    );
    await page.clock.setFixedTime(new Date("2026-12-21T05:00:00+09:00"));
    await page.reload();
    await page.getByRole("tab", { name: "전체", exact: true }).click();
    await expect(achieved).toHaveCount(0);
    await expect(check("물 마시기")).toBeVisible();
  });
}

test("a weekly check sparkles locally when the artwork is offscreen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.clock.setFixedTime(new Date("2026-12-15T22:00:00+09:00"));
  // With the shorter integrated hero, include real daily rows so the
  // weekly check can still be centered with the artwork fully offscreen.
  await previousInstall(page);
  await addGoal(page, "근력 운동");
  await page.locator("#tab-all").click();
  await page.setViewportSize({ width: 390, height: 420 });
  const button = page.locator("#weekly-habits .wh-action");
  await button.evaluate(b => b.scrollIntoView({ block: "center" }));
  await expect(page.locator(".practice-lights")).not.toBeInViewport();
  await page.evaluate(() => {
    const original = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const root = document.documentElement;
      if (this.closest(".check-sparkles")) {
        root.dataset.twinkles = String(1 + Number(root.dataset.twinkles ?? 0));
      }
      if (this.closest(".practice-lights")) root.dataset.pulse = "true";
      return original.apply(this, args);
    };
  });
  await button.click();
  const fold = page.locator(".wh-today-toggle");
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("html")).toHaveAttribute("data-twinkles", "3");
  await expect(page.locator("html")).not.toHaveAttribute("data-pulse", "true");
  await fold.click();
  await button.click();
  await expect(fold).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-twinkles", "3");
});

for (const compact of [false, true]) {
  test(`weekly correction returns focus to the moved goal, compact=${compact}`, async ({ page }) => {
    await page.setViewportSize({ width: compact ? 320 : 430, height: 780 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.clock.setFixedTime(new Date("2026-12-15T22:00:00+09:00"));
    if (compact) await page.addInitScript(() => localStorage.setItem("byeolharu_compact_view_v1", "1"));
    await openHome(page);
    if (!compact) await page.getByRole("button", { name: "다크 모드로 전환" }).click();
    await addGoal(page, "외국어 듣기", true);
    const week = page.locator("#weekly-habits");
    const card = week.locator(".wh-name").filter({ hasText: "외국어 듣기" });
    const fold = week.locator(".wh-achieved-toggle");
    const dialog = page.getByRole("dialog");
    const save = dialog.getByRole("button", { name: /^(기록 저장|실천 취소)$/, exact:true });
    await card.press("Enter");
    await page.getByRole("button",{name:"오늘 기록하기"}).click();
    await dialog.getByRole("button", { name: "기록 늘리기" }).press("Space");
    await save.press("Enter");
    await expect(dialog).toHaveCount(0);
    await page.getByLabel("뒤로 가기").click();
    await expect(dialog).toHaveCount(0);
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await expect(fold).toBeFocused();
    await page.keyboard.press("Enter");
    await card.press("Enter");
    await page.getByRole("button",{name:"오늘 기록 수정"}).click();
    await dialog.getByRole("button", { name: "기록 줄이기" }).press("Space");
    await save.press("Enter");
    await expect(dialog).toHaveCount(0);
    await page.getByLabel("뒤로 가기").click();
    await expect(fold).toHaveCount(0);
    await expect(card).toBeFocused();
    await expect(week.locator(".wh-action")).toHaveAccessibleDescription(/0회.*1회 남음/);
    await card.press("Enter");
    await page.keyboard.press("Escape");
    await expect(card).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("focus follows a weekly title during delayed folding without stealing focus elsewhere", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.clock.setFixedTime(new Date("2026-12-15T22:00:00+09:00"));
  await openHome(page);
  await addGoal(page, "주간 걷기");
  await addGoal(page, "저녁 독서");
  const week = page.locator("#weekly-habits");
  const first = week.locator(".wh-card").filter({ hasText: "주간 걷기" });
  const fold = week.locator(".wh-today-toggle");
  await first.locator(".wh-action").press("Space");
  await page.keyboard.press("Shift+Tab");
  await expect(first.locator(".wh-name")).toBeFocused();
  await expect(fold).toHaveText("오늘 실천한 습관 1개");
  await expect(fold).toBeFocused();
  await week.locator(".wh-action").press("Space");
  const review = week.getByRole("button", { name: "이번 주 현황" });
  await review.focus();
  await expect(fold).toHaveText("오늘 실천한 습관 2개");
  await expect(review).toBeFocused();
});
