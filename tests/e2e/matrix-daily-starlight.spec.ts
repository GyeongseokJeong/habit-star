import { openRecap } from "./fixtures/open-recap";
import { previousInstall } from "./fixtures/previous-install";
import { openHome } from "./fixtures/open-home";
import { expect, test } from "@playwright/test";

test.use({ timezoneId: "Asia/Seoul" });

test("calendar intensity reflects scheduled habits, not only recorded ratings", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-11-28T09:00:00+09:00"));
  await page.addInitScript(() => {
    const records = (count: number, done: number, repeatDays?: number[]) =>
      Array.from({ length: count }, (_, i) => ({
        id: `habit-${i}`, title: `습관 ${i + 1}`, icon: "⭐", timeGroup: "morning",
        alarmEnabled: false, completed: i < done, rating: i < done ? 5 : 0, memo: "", repeatDays,
      }));
    localStorage.setItem("byeolharu_v1_day", "2026-11-28");
    localStorage.setItem("byeolharu_v1_habits", JSON.stringify(records(8, 1)));
    localStorage.setItem("byeolharu_v1_history", JSON.stringify({
      "2026-11-24": records(8, 8),
      "2026-11-25": records(8, 4),
      "2026-11-26": records(8, 0, [6]),
      "2026-11-29": records(8, 8),
    }));
  });
  await openHome(page);
  await page.locator("#home-review").click();
  await page.locator("#tab-matrix").click();
  await openRecap(page);
  const today = page.getByRole("button", { name: /11월 28일 오늘, 1\/8 실천, 하루 별빛 12\.5%/ });
  await expect(today).toHaveClass(/tier-1/);
  await expect(page.getByRole("button", { name: /11월 25일, 4\/8 실천.*하루 별빛 50%/ })).toHaveClass(/tier-3/);
  await expect(page.getByRole("button", { name: /11월 24일, 8\/8 실천.*하루 별빛 100%/ })).toHaveClass(/tier-5/);
  await expect(page.getByRole("button", { name: /11월 26일, 예정된 습관 없음/ })).toHaveClass(/tier-0/);
  await expect(page.getByRole("button", { name: /11월 27일, 기록 없음/ })).toHaveClass(/tier-0/);
  await expect(page.getByRole("button", { name: /11월 29일, 미래 날짜/ })).toBeDisabled();
  await expect(page.locator(".calendar-summary > div").first()).toContainText("3일");
  const footprint = page.getByRole("region", { name: "11월의 발자취" });
  await expect(footprint).toContainText("총 13회 실천");
  await expect(footprint.getByRole("listitem")).toHaveCount(8);
  await expect(footprint.getByRole("listitem").first()).toContainText("3회");
  await expect(footprint.getByRole("listitem").last()).toContainText("1/3회 33%");
  await today.click();
  await expect(page.getByRole("heading", { name: "1/8 실천 · 하루 별빛 12.5%" })).toBeVisible();
  await expect(page.getByRole("dialog")).not.toContainText(/별점|★/);
});

test("actual home, streak and calendar exclude prefilled demo completion without deleting it", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-08T09:00:00+09:00"));
  await previousInstall(page);
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  const metrics = page.getByRole("region", { name: "오늘의 통계" });
  const completion = metrics.locator(".completion-metric .metric-value");
  await expect(completion).toHaveText("0/ 1");
  await expect(metrics.locator(".metric").nth(1).locator(".metric-value")).toHaveText("0일");
  await page.locator("#home-review").click();
  await page.locator("#tab-matrix").click();
  await openRecap(page);
  const date = page.getByRole("button", { name: /12월 8일 오늘, 0\/1 실천, 하루 별빛 0%/ });
  await expect(date).toHaveClass(/tier-0/);
  await expect(page.locator(".calendar-summary > div").first()).toContainText("0일");
  await expect(page.getByRole("region", { name: "12월의 발자취" })).toContainText("총 0회 실천");
  await expect(page.getByRole("region", { name: "12월의 발자취" })).toContainText("아직 실천 기록이 없어요.");
  await date.click();
  const detail = page.getByRole("dialog", { name: "12월 8일의 별 기록" });
  await expect(detail.getByRole("heading", { name: "0/1 실천 · 하루 별빛 0%" })).toBeVisible();
  await expect(detail.getByText("미온수 한 잔 & 영양제", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "닫기", exact: true }).click();
  await page.getByLabel("홈으로 돌아가기").click();
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await page.getByRole("button", { name: "완료한 습관 1개", exact: true }).click();
  const demo = page.locator(".habit-card").filter({ has: page.getByRole("heading", { name: "미온수 한 잔 & 영양제", exact: true }) });
  await expect(demo.locator(".habit-sample-badge")).toBeVisible();
  // Deliberately uncheck and recheck the seeded habit. It becomes an actual observation.
  await demo.locator(".daily-check").click();
  await expect(page.locator(".normal-pending-list")).toContainText("미온수 한 잔");
  await demo.locator(".daily-check").click();
  await expect(completion).toHaveText("1/ 2");
  await expect(metrics.locator(".metric").nth(1).locator(".metric-value")).toHaveText("1일");
  await page.reload();
  await expect(completion).toHaveText("1/ 2");
  // The same actual scheduled denominator drives the new constellation reward.
  await page.getByRole("button", { name: /나의 별자리 STAGE 1/ }).click();
  const growth = page.getByRole("dialog", { name: "나의 별자리" });
  await expect(growth.locator(".constellation-growth-numbers strong")).toHaveText("2점");
  await growth.getByRole("button", { name: "닫기", exact: true }).click();
  await page.locator("#home-review").click();
  await page.locator("#tab-matrix").click();
  await openRecap(page);
  const verified = page.getByRole("button", { name: /12월 8일 오늘, 1\/2 실천, 하루 별빛 50%/ });
  await expect(verified).toHaveClass(/tier-3/);
  await expect(page.locator(".calendar-summary > div").first()).toContainText("1일");
  const footprint = page.getByRole("region", { name: "12월의 발자취" });
  await expect(footprint).toContainText("총 1회 실천");
  await expect(footprint.getByRole("listitem")).toHaveCount(2);
  await expect(footprint.getByRole("listitem").first()).toContainText("미온수 한 잔 & 영양제1/1회 100%");
  await verified.click();
  await expect(detail.getByText("미온수 한 잔 & 영양제", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "닫기", exact: true }).click();
  await page.getByLabel("홈으로 돌아가기").click();
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  if (!await demo.isVisible()) await page.locator(".normal-done-toggle").click();
  await demo.locator(".daily-check").click();
  await expect(completion).toHaveText("0/ 2");
  await page.locator("#home-review").click();
  await page.locator("#tab-matrix").click();
  await openRecap(page);
  await expect(footprint).toContainText("총 0회 실천");
  await expect(footprint.getByRole("listitem")).toHaveCount(2);
  await expect(footprint.locator(".monthly-footprint-count")).toHaveText(["0/1회 0%", "0/1회 0%"]);
});
