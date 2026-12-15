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
    await openHome(page);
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
    await expect(week.locator(".wh-card").last()).toContainText("근력 운동");
    await expect(fold).toHaveCount(0);
    await check("점심 산책").focus();
    await page.keyboard.press("Space");
    await expect(fold).toContainText("오늘 실천한 습관 2개");
    await expect(fold).toBeFocused();
    await expect(week.locator(".wh-card")).toHaveCount(1);
    await undo.click();
    await expect(fold).toHaveCount(0);
    await expect(check("점심 산책")).toHaveAttribute("aria-pressed", "false");
    await check("점심 산책").click();
    await expect(fold).toBeVisible();
    await check("물 마시기").click();
    await expect(week).toContainText("목표 달성");
    const achieved = week.locator(".wh-achieved-toggle");
    await expect(achieved).toHaveText("이번 주 달성 1개");
    await expect(fold).toHaveText("오늘 실천한 습관 2개");
    await expect(week.locator(".wh-detail-arrow, .completed-preview")).toHaveCount(0);
    await achieved.click();
    await expect(check("물 마시기")).toHaveCount(0);
    await expect(week.locator(".wh-finished")).toHaveCount(1);
    await week.locator(".wh-name").filter({ hasText: "물 마시기" }).click();
    const detail = page.getByRole("dialog");
    await expect(detail.getByRole("button", { name: "1회 더하기" })).toBeDisabled();
    await expect(detail.getByRole("button", { name: "1회 빼기" })).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(detail).toHaveCount(0);
    await achieved.click();
    await expect(daily).toHaveText(baseline);
    await page.reload();
    await page.getByRole("tab", { name: "전체", exact: true }).click();
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await fold.click();
    await expect(check("근력 운동")).toHaveAttribute("aria-pressed", "true");
    await check("근력 운동").click();
    await expect(fold).toHaveCount(0);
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
