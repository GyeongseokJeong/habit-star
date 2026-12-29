import { backHome, openRecord } from "./fixtures/detail";
import { openHome } from "./fixtures/open-home";
import { expect, test } from "@playwright/test";

test.use({ timezoneId: "Asia/Seoul" });

async function createHabit(page: import("@playwright/test").Page, title: string) {
  await openHome(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  const modal = page.getByRole("dialog", { name: "나를 위한 새로운 습관" });
  await modal.getByPlaceholder("예: 하루 10분 책 읽기").fill(title);
  await modal.getByRole("button", { name: "새 습관 추가하기" }).click();
  await page.getByRole("tab", { name: "전체", exact: true }).click();
}

test("V5.2-A.1 daily memo, practice and undo are independent", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-21T12:00:00+09:00"));
  await createHabit(page, "C3 메모 확인");
  await page.locator(".habit-card").filter({ hasText: "C3 메모 확인" }).locator(".card-content").click();
  const metric = page.locator(".hd-metric");
  await expect(metric).toContainText("0 / 7일");
  const dialog = await openRecord(page);
  await expect(dialog.getByRole("button", {name:"실천 완료하기",exact:true})).toBeEnabled();
  await dialog.getByRole("button",{name:"미완료",exact:true}).click();
  await expect(dialog.locator(".record-save button")).toBeDisabled();
  const memo = dialog.getByRole("textbox");
  await memo.fill("내가 쓴 뿌듯함의 기록");
  const keyword = dialog.getByRole("button", { name: /뿌듯함/ });
  await keyword.click();
  await expect(keyword).toHaveAttribute("aria-pressed", "true");
  await expect(memo).toHaveValue("내가 쓴 뿌듯함의 기록");
  await keyword.click();
  await expect(keyword).toHaveAttribute("aria-pressed", "false");
  await expect(memo).toHaveValue("내가 쓴 뿌듯함의 기록");
  await expect(dialog.getByRole("button", { name: /상세 [1-5]점/ })).toHaveCount(0);
  await dialog.getByRole("button", {name:"메모 저장"}).click();
  await expect(dialog).toHaveCount(0);
  await expect(metric).toContainText("0 / 7일");
  await expect(page.locator(".hd .rv-days [aria-label*='메모 있음']")).toHaveCount(1);
  await openRecord(page);
  await expect(memo).toHaveValue("내가 쓴 뿌듯함의 기록");
  await dialog.getByRole("button", { name: "실천 완료", exact:true }).click();
  await dialog.getByRole("button", { name: "실천 완료하기", exact:true }).click();
  await expect(metric).toContainText("1 / 7일");
  await openRecord(page);
  await expect(memo).toHaveValue("내가 쓴 뿌듯함의 기록");
  await dialog.getByRole("button", {name:"미완료",exact:true}).click();
  await dialog.getByRole("button", {name:"실천 취소",exact:true}).click();
  await expect(metric).toContainText("0 / 7일");
  await expect(page.locator(".hd .rv-days [aria-label*='메모 있음']")).toHaveCount(1);
  await backHome(page);
  await expect(page.locator(".normal-pending-list .habit-card").filter({ hasText: "C3 메모 확인" })).toBeVisible();
});

test("C3 reflection entry for insufficient history returns directly to today's all tab", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
  await page.locator("#home-review").click();
  await page.locator("#tab-matrix").click();
  await page.getByRole("tab", { name: "습관", exact: true }).click();
  await expect(page.getByText("홈에서 습관을 추가하면 이곳에 기록이 쌓여요.")).toBeVisible();
  await page.getByRole("button", { name: "홈으로 돌아가기" }).click();
  await expect(page.getByRole("heading", { name: "돌아보기", exact: true })).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "전체", exact: true })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".metrics")).toBeVisible();
});

test("declining Escape once preserves the nested correction and memo",async({page})=>{
  await page.clock.setFixedTime(new Date("2026-12-15T12:00:00+09:00"));
  await createHabit(page,"메모 보호");
  await page.clock.setFixedTime(new Date("2026-12-16T12:00:00+09:00"));
  await page.reload();
  await page.getByRole("tab",{name:"전체",exact:true}).click();
  await page.locator(".habit-card .card-content").click();
  await page.getByLabel("12.15 기록 보기").click();
  await page.getByText("15일 기록하기").click();
  const sheet=page.getByRole("dialog",{name:"15일 기록하기"});
  await sheet.getByRole("textbox",{name:"메모 (선택)"}).fill("유지할 메모");
  const prompt = page.getByRole("dialog", { name: "저장하지 않고 나갈까요?" });
  await page.keyboard.press("Escape");
  await expect(prompt.getByRole("button", { name: "계속 작성" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(prompt).toHaveCount(0);
  await expect(sheet.getByRole("textbox")).toHaveValue("유지할 메모");

  // Android Back uses these same controls, with the confirmation taking priority.
  await sheet.getByRole("button", { name: "닫기" }).click();
  await prompt.locator("[data-confirm-cancel]").click();
  await expect(sheet.getByRole("textbox")).toHaveValue("유지할 메모");
  await sheet.getByRole("button", { name: "닫기" }).click();
  await prompt.getByRole("button", { name: "변경사항 버리기" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator(".hd-edit")).toBeFocused();
  await page.getByText("15일 기록하기").click();
  await expect(sheet.getByRole("textbox")).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(prompt).toHaveCount(0);
});

test("V5.2-A.1 500-character memo includes separators, preserves text and leaves completion unchanged", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.clock.setFixedTime(new Date("2026-12-21T12:00:00+09:00"));
  await createHabit(page, "물 마시기");
  const card = page.locator(".habit-card").filter({ hasText: "물 마시기" });
  await card.locator(".card-content").click();
  const sheet = await openRecord(page);
  const input = sheet.getByRole("textbox");
  const chip = sheet.getByRole("button", { name: "뿌듯함" });
  await expect(sheet.locator(".record-chips [aria-expanded]")).toHaveCSS("display", "flex");
  await sheet.getByRole("button",{name:"미완료",exact:true}).click();
  const body = "가".repeat(494);
  await input.fill(body + "나");
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "false");
  await expect(sheet.getByRole("alert")).toContainText("500자");
  await expect(input).toHaveValue(body + "나");
  await input.fill(body);
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(sheet.locator(".record-label")).toContainText("500 / 500");
  await input.focus();
  await page.setViewportSize({ width: 320, height: 385 });
  await expect(sheet.locator(".record-save button")).toBeInViewport({ ratio: 0.99 });
  await expect(input).toBeInViewport();
  await page.setViewportSize({ width: 320, height: 640 });
  await sheet.getByRole("button", { name: "메모 저장" }).click();
  const saved = page.locator(".hd-saved");
  await expect(saved.locator("p")).toHaveText(body);
  await saved.getByRole("button", { name: "더 보기" }).click();
  await expect(saved.locator("p")).toHaveAttribute("data-full", "true");
  await expect(page.locator(".hd-metric")).toContainText("0 / 7일");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.reload();
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await card.locator(".card-content").click();
  await openRecord(page);
  await expect(input).toHaveValue(body);
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(sheet.locator(".record-save button")).toBeDisabled();
});
