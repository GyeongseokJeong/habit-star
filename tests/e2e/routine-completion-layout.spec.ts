import { previousInstall } from "./fixtures/previous-install";
import { openHome } from "./fixtures/open-home";
import { expect, test } from "@playwright/test";
import { seedLegacyFiveHabits } from "./fixtures/legacy-five-habits";

async function setCompact(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "계정 및 데이터 관리" }).click();
  await page.getByRole("button", { name: "앱 설정", exact: true }).click();
  const toggle = page.getByRole("switch", { name: "간편 보기" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "닫기" }).click();
}

test("all time tabs and calendar keep each view’s approved content gap", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();

  for (const mode of ["normal", "compact"]) {
    if (mode === "compact") await setCompact(page);
    for (const label of ["전체", "아침", "낮", "밤"]) {
      await page.getByRole("tab", { name: label, exact: true }).click();
      const distance = await page.evaluate(() => {
        const tabs = document.querySelector(".tabs")!.getBoundingClientRect();
        const panel = document.querySelector("#routine-panel")!.getBoundingClientRect();
        return panel.top - tabs.bottom;
      });
      const expected = mode === "normal" ? 12 : 8;
      expect(distance, `${mode} / ${label} spacing`).toBeGreaterThanOrEqual(expected - 0.5);
      expect(distance, `${mode} / ${label} spacing`).toBeLessThanOrEqual(expected + 0.5);
    }
    await page.locator("#home-review").click();
  await page.locator("#tab-matrix").click();
    await expect(page.locator(".review-nav")).toBeVisible();
    expect(await page.evaluate(()=>document.querySelector(".review-nav")!.getBoundingClientRect().bottom<=document.querySelector("#routine-panel")!.getBoundingClientRect().top)).toBe(true);
    await page.getByLabel("홈으로 돌아가기").click();
  }
});

test("the normal completion message and its folded list fit in the original empty state height", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await previousInstall(page);
  await page.getByRole("tab", { name: "낮", exact: true }).click();
  const empty = page.locator(".empty-time-routine");
  await expect(empty).toBeVisible();
  const emptyHeight = await empty.evaluate((card) => card.getBoundingClientRect().height);
  await page.getByRole("tab", { name: "아침", exact: true }).click();
  const completed = page.locator(".routine-completion-card");
  await expect(completed).toBeVisible();
  const toggle = page.locator(".normal-habit-list .done-toggle");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  const completedHeight = await completed.evaluate((card) => card.getBoundingClientRect().height);
  expect(completedHeight).toBe(140);
  const total = await toggle.evaluate(button => button.getBoundingClientRect().bottom) -
    await completed.evaluate(card => card.getBoundingClientRect().top);
  expect(total).toBe(140 + 10 + 48);
  expect(total).toBeLessThanOrEqual(emptyHeight);
});

test("morning and day completion copy does not claim the whole day is finished", async ({ page }) => {
  await seedLegacyFiveHabits(page);
  await openHome(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
  await page.getByRole("tab", { name: "아침", exact: true }).click();
  await expect(page.locator(".routine-completion-card")).toContainText("아침 루틴을 모두 마쳤어요");
  await expect(page.locator(".routine-completion-card")).toHaveCSS("border-top-style", "solid");
  await expect(page.locator(".routine-completion-card")).toHaveCSS("min-height", "140px");
  await expect(page.locator(".normal-done-toggle")).toContainText("완료한 습관 2개");
  // The only seeded daytime habit is already completed: no duplicate preview.
  await expect(page.locator(".upcoming-heading")).toHaveCount(0);

  await page.getByRole("tab", { name: "낮", exact: true }).click();
  await expect(page.locator(".routine-completion-card")).toContainText("낮 루틴을 모두 마쳤어요");
  await expect(page.getByRole("button", { name: "완료한 습관 1개", exact: true })).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await expect(page.locator(".routine-completion-card")).toHaveCount(0);

  await page.getByRole("tab", { name: "밤", exact: true }).click();
  const pending = page.locator(".normal-pending-list .habit-card");
  for (let remaining = await pending.count(); remaining > 0; remaining--) {
    const card = pending.first();
    const title = (await card.locator("h3").innerText()).trim();
    await card.getByRole("button", { name: title + " 실천하기" }).click();
    await expect(pending).toHaveCount(remaining - 1, { timeout: 5000 });
  }
  await expect(page.locator(".routine-completion-card")).toContainText("밤 루틴을 모두 마쳤어요");
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await expect(page.locator(".routine-completion-card")).toContainText("오늘의 실천을 모두 마쳤어요 ✨");
  await expect(page.locator(".routine-completion-card")).toHaveCSS("min-height", "140px");
  await expect(page.locator(".routine-completion-card")).toHaveCSS("border-top-style", "solid");
  await expect(page.locator(".routine-completion-link")).toHaveCount(0);
});

test("other-period cards stay hidden while their records remain in day and all folds", async ({ page }) => {
  await seedLegacyFiveHabits(page);
  await openHome(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
  await page.getByRole("tab", { name: "낮", exact: true }).click();
  await expect(page.getByRole("button", { name: "완료한 습관 1개", exact: true })).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "완료한 습관 1개", exact: true }).click();
  const completed = page.locator(".normal-completed-list .habit-card").first();
  const title = (await completed.locator("h3").innerText()).trim();
  await completed.getByRole("button", { name: title + " 실천 취소" }).click();
  const pending = page.locator(".normal-pending-list .habit-card");
  await expect(pending).toHaveCount(1, { timeout: 5000 });

  await page.getByRole("tab", { name: "아침", exact: true }).click();
  await expect(page.locator(".upcoming-heading")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: title, exact: true })).toHaveCount(0);

  await page.getByRole("tab", { name: "낮", exact: true }).click();
  const dayCard = page.locator(".normal-pending-list .habit-card").filter({ hasText: title });
  await expect(dayCard).toBeVisible();
  await dayCard.getByRole("button", { name: title + " 실천하기" }).click();
  await expect(pending).toHaveCount(0, { timeout: 5000 });
  await expect(page.getByRole("button", { name: "완료한 습관 1개", exact: true })).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("button", { name: "완료한 습관 1개", exact: true }).click();
  await expect(page.locator(".normal-completed-list .habit-card").filter({ hasText: title })).toBeVisible();

  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await page.locator(".normal-done-toggle").click();
  await expect(page.locator(".normal-completed-list .habit-card").filter({ hasText: title })).toBeVisible();
});

test("compact view uses scoped completion copy and keeps completed items folded", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedLegacyFiveHabits(page);
  await openHome(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
  await setCompact(page);
  await page.getByRole("tab", { name: "아침", exact: true }).click();
  await expect(page.locator(".routine-completion-card")).toContainText("아침 루틴을 모두 마쳤어요");
  await expect(page.locator(".routine-completion-card")).toHaveCSS("min-height", "88px");
  await expect(page.locator(".compact-done-toggle")).toContainText("완료한 습관 2개");
  await expect(page.locator(".compact-completed-list")).toHaveCount(0);
  await page.getByRole("tab", { name: "낮", exact: true }).click();
  await expect(page.locator(".routine-completion-card")).toContainText("낮 루틴을 모두 마쳤어요");
  await expect(page.getByRole("button", { name: "완료한 습관 1개", exact: true })).toHaveAttribute("aria-expanded", "false");
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await expect(page.locator(".routine-completion-card")).toHaveCount(0);
});

test("completed day tab links to All when later night habits remain", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-19T14:00:00+09:00"));
  await page.setViewportSize({ width: 390, height: 844 });
  await seedLegacyFiveHabits(page);
  await openHome(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
  await page.getByRole("tab", { name: "낮", exact: true }).click();

  const completion = page.locator(".routine-completion-card");
  await expect(completion).toContainText("낮 루틴을 모두 마쳤어요");
  const shortcut = completion.locator(".routine-completion-link");
  await expect(shortcut).toContainText("다른 시간대에 예정된 습관 2개");
  await expect(shortcut).toContainText("전체 보기");
  await expect(shortcut).toHaveCSS("min-height", "44px");
  await expect(page.locator(".earlier-pending-link, .upcoming-heading")).toHaveCount(0);
  await expect(page.locator(".normal-pending-list .habit-card")).toHaveCount(0);
  await expect(page.locator(".closing-footer")).toBeVisible();

  await shortcut.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("tab", { name: "전체", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: "전체", exact: true })).toBeFocused();
  await expect(page.locator(".normal-pending-list .habit-card")).toHaveCount(2);
  await expect(page.locator(".routine-completion-card")).toHaveCount(0);
});

test("compact completed time tab shows the same link and preserves 88px minimum", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await seedLegacyFiveHabits(page);
  await openHome(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
  await setCompact(page);
  await page.getByRole("tab", { name: "낮", exact: true }).click();
  const completion = page.locator(".routine-completion-card");
  await expect(completion).toContainText("낮 루틴을 모두 마쳤어요");
  await expect(completion).toHaveCSS("min-height", "88px");
  const shortcut = completion.locator(".routine-completion-link");
  await expect(shortcut).toContainText("다른 시간대에 예정된 습관 2개");
  await shortcut.click();
  await expect(page.getByRole("tab", { name: "전체", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".compact-habit-group .compact-habit-card")).toHaveCount(2);
});
