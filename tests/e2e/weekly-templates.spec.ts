import { expect, test, type Page } from "@playwright/test";
import { openHome } from "./fixtures/open-home";

test.use({ timezoneId: "Asia/Seoul" });
async function picker(page: Page, group: string) {
  await page.locator(".add-button").click();
  const form = page.getByRole("dialog", { name: "나를 위한 새로운 습관" });
  await form.getByRole("button", { name: "더 많은 템플릿 보기" }).click();
  await form.getByRole("button", { name: group, exact: true }).click();
  return form;
}
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-14T22:00:00+09:00"));
  await openHome(page);
  await page.getByRole("tab", { name: "전체", exact: true }).click();
});

test("zero limits always log occurrences, retain undo and stay visible", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.getByRole("button", { name: "다크 모드로 전환" }).click();
  for (const [title, activity] of [
    ["금연", "흡연"],
    ["금주", "음주"],
  ]) {
    const form = await picker(page, "금연·금주");
    const option = form.getByRole("button", { name: title + " 템플릿", exact: true });
    await expect(option).toContainText("주 0일 · " + activity + "한 날 기록");
    await option.click();
    await expect(form.locator(".template-categories")).toHaveCount(0);
    await expect(form.getByLabel("주간 횟수")).toHaveValue("0");
    await expect(form.getByLabel("하루 한 번만 인정")).toBeChecked();
    await expect(
      form.getByLabel("홈 위젯에 이 제한 습관 표시"),
    ).not.toBeChecked();
    await expect(form.getByLabel("예정 시간")).toHaveCount(0);
    await expect(form.locator(".wh-mode")).toContainText(
      activity + "한 날만 기록해요.",
    );
    expect(await form.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(
      true,
    );
    if (title === "금연")
      await page.screenshot({ path: info.outputPath("limits.png") });
    await form.getByRole("button", { name: "새 습관 추가하기" }).click();
    await expect(form).toHaveCount(0);
    const card = page.locator(".wh-card").filter({ hasText: title });
    await expect(card).toContainText("유지 중");
    await card.locator(".wh-name").click();
    await expect(page.locator(".hd-metric")).toHaveText("—");
    await expect(page.locator(".hd-message")).toContainText("오늘 기록 미확인");
    await page.getByRole("button",{name:"오늘 기록하기"}).click();
    const detail=page.getByRole("dialog",{name:"오늘 기록하기"});
    await detail.getByRole("button",{name:activity+"함"}).click();
    await expect(detail).toContainText("한도 1일 초과");
    await expect(detail).toContainText(activity+" 기록");
    await detail.getByRole("button",{name:"선택 취소"}).click();
    await expect(detail).toContainText("미확인");
    const markZero = detail.getByRole("button", { name: activity+" 없음" });
    const save = detail.getByRole("button", { name: "기록 저장", exact: true });
    await expect(save).toBeDisabled();
    await markZero.click();
    await expect(detail).toContainText("0일 · 유지 중");
    await expect(save).toBeEnabled();
    await markZero.click();
    await expect(save).toBeDisabled();
    await detail.getByRole("button",{name:"닫기"}).click();
    await page.getByLabel("뒤로 가기").click();
    const button = card.locator(".wh-action");
    await expect(button).toHaveText(activity + " 기록");
    await button.click();
    await expect(button).toHaveText("기록 취소");
    await expect(card).toContainText("1일 초과");
    await expect(card.locator(".wh-check")).toHaveCount(0);
  }
  await page.reload();
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await expect(page.locator(".wh-log")).toHaveText(["기록 취소", "기록 취소"]);
  await expect(page.locator(".wh-done-toggle")).toHaveCount(0);
  await page.locator(".wh-log").first().click();
  await expect(page.locator(".wh-log").first()).toHaveText("흡연 기록");
  await expect(page.locator(".wh-card").first()).toContainText("유지 중");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("template categories apply editable rules and preserve manual name, time and days", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const form = await picker(page, "운동");
  const button = (name: string) =>
    form.getByRole("button", { name, exact: true });
  const name = form.getByPlaceholder("예: 하루 10분 책 읽기");
  const time = form.getByLabel("예정 시간");
  const count = form.getByLabel("주간 횟수");
  const once = form.getByLabel("하루 한 번만 인정");
  await expect(form.locator(".template-categories button")).toHaveCount(6);
  await button("근력 운동 템플릿").click();
  await expect(button("주간 목표")).toHaveAttribute("aria-pressed", "true");
  await expect(count).toHaveValue("3");
  await expect(once).toBeChecked();
  await expect(button("🏋️ 아이콘")).toHaveAttribute("aria-pressed", "true");
  await expect(time).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("exercise.png") });
  await button("더 많은 템플릿 보기").click();
  await button("계단 오르기 템플릿").click();
  await expect(once).not.toBeChecked();
  await expect(count).toHaveValue("5");
  await button("더 많은 템플릿 보기").click();
  await button("금연·금주").click();
  await button("음주 줄이기 템플릿").click();
  await expect(count).toHaveValue("2");
  await expect(once).toBeChecked();
  await form.getByLabel("홈 위젯에 이 제한 습관 표시").check();
  await button("더 많은 템플릿 보기").click();
  await button("금연 템플릿").click();
  await expect(
    form.getByLabel("홈 위젯에 이 제한 습관 표시"),
  ).not.toBeChecked();
  await button("더 많은 템플릿 보기").click();
  await button("술 없이 보낸 하루 템플릿").click();
  await expect(count).toHaveCount(0);
  await expect(button("요일 지정")).toHaveAttribute("aria-pressed", "true");
  await expect(time).toHaveCount(0);
  await button("아침").click();
  await button("평일").click();
  await name.fill("우리 동네 달리기");
  await time.fill("08:15");
  await button("더 많은 템플릿 보기").click();
  await button("운동").click();
  await button("러닝 20분 템플릿").click();
  await expect(time).toHaveValue("08:15");
  await expect(name).toHaveValue("우리 동네 달리기");
  await button("요일 지정").click();
  await expect(button("평일")).toHaveAttribute("aria-pressed", "true");
  await button("주간 목표").click();
  await count.fill("4");
  await button("새 습관 추가하기").click();
  await expect(form).toHaveCount(0);
  await expect(page.locator(".wh-name")).toHaveAccessibleName(
    /우리 동네 달리기, 주 4회 목표/,
  );
  await page.locator(".wh-check").click();
  await expect(page.locator(".wh-card")).toContainText("3회 남음");
  await page.getByRole("tab", { name: "저녁", exact: true }).click();
  await expect(page.locator(".wh-card")).toHaveCount(0);
  await page.getByRole("tab", { name: "아침", exact: true }).click();
  await expect(page.locator(".wh-check")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});
