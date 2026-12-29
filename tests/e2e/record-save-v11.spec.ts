import { expect, test, type Page } from "@playwright/test";
import { openRecord } from "./fixtures/detail";
import { openHome } from "./fixtures/open-home";

test.use({ timezoneId: "Asia/Seoul" });

async function setup(
  page: Page,
  mode: "daily" | "once" | "repeat" | "limit" = "daily",
) {
  await page.clock.setFixedTime(new Date("2026-12-21T12:00:00+09:00"));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "vibrate", {
      value: () => {
        const body = document.body;
        body.dataset.taps = String(Number(body.dataset.taps ?? 0) + 1);
        return true;
      },
    });
  });
  await openHome(page);
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  const f = page.getByRole("dialog", { name: "나를 위한 새로운 습관" });
  const name = mode === "limit" ? "음주 줄이기" : "물 마시기";
  await f.getByPlaceholder("예: 하루 10분 책 읽기").fill(name);
  if (mode !== "daily") {
    await f
      .getByRole("button", {
        name: mode === "limit" ? "주간 제한" : "주간 목표",
        exact: true,
      })
      .click();
    if (mode === "repeat") await f.getByLabel("하루 한 번만 인정").uncheck();
  }
  await f.getByRole("button", { name: "새 습관 추가하기" }).click();
  await expect(f).toHaveCount(0);
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  const card = page
    .locator(mode === "daily" ? ".habit-card .card-content" : "button.wh-name")
    .filter({ hasText: name });
  await card.click();
  return {
    card,
    sheet: await openRecord(page),
    swipe: page.locator(".hd-swipe"),
    today: page.locator(".hd .rv-days [aria-current=date]"),
  };
}

test("V1.1 preselection is a draft, success animates once, undo persists and stays recordable", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { card, sheet, swipe, today } = await setup(page);
  const choice = sheet.getByRole("button", { name: "실천 완료", exact: true });
  const save = sheet.getByRole("button", {
    name: "실천 완료하기",
    exact: true,
  });
  await expect(choice).toHaveAttribute("aria-pressed", "true");
  await expect(save).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(today).toContainText("미완료");
  await expect(swipe.locator(".hd-metric")).toContainText("0 / 7일");
  await openRecord(page);
  await save.click();
  await expect(sheet).toHaveCount(0);
  await expect(swipe).toHaveAttribute("data-record-effect", "complete");
  await expect(swipe.locator(".hd-metric")).toContainText("1 / 7일");
  await expect(today.locator(".hd-sparkles i")).toHaveCount(3);
  await expect(page.locator("body")).toHaveAttribute("data-taps", "1");
  await expect
    .poll(() =>
      today.evaluate(
        (el) =>
          getComputedStyle(el).outlineColor === getComputedStyle(el).color,
      ),
    )
    .toBe(true);
  await page.screenshot({ path: info.outputPath("completed.png") });
  await openRecord(page);
  await sheet.getByRole("button", { name: "미완료", exact: true }).click();
  await sheet.getByRole("button", { name: "실천 취소", exact: true }).click();
  await expect(swipe).toHaveAttribute("data-record-effect", "decrease");
  await expect(swipe.locator(".hd-sparkles")).toHaveCount(0);
  await expect(page.locator("body")).toHaveAttribute("data-taps", "1");
  await expect(page.locator(".hd-edit")).toHaveText("오늘 기록하기");
  await page.reload();
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await card.click();
  await openRecord(page);
  await expect(choice).toHaveAttribute("aria-pressed", "false");
  await expect(sheet.locator(".record-save button")).toBeDisabled();
});

test("V1.1 keyboard-sized memo keeps the outcome above Save, without completing or pulsing", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 690 });
  const { sheet, today, swipe } = await setup(page);
  const area = sheet.getByRole("textbox");
  const note = sheet.locator(".record-save-note");
  await area.fill("오늘은 쉬었어요.");
  await page.setViewportSize({ width: 320, height: 380 });
  await expect(note).toHaveText("실천 완료와 메모가 함께 저장돼요.");
  await expect(note).toBeInViewport({ ratio: 0.99 });
  await expect(sheet.locator(".record-save button")).toBeInViewport({
    ratio: 0.99,
  });
  await expect(area).toBeInViewport();
  await page.screenshot({ path: info.outputPath("memo-compact.png") });
  await sheet.getByRole("button", { name: "미완료", exact: true }).click();
  await expect(note).toHaveText("실천 상태는 그대로 두고 메모만 저장해요.");
  await expect(sheet.locator(".rv-credit")).toHaveCount(0);
  await sheet.getByRole("button", { name: "메모 저장" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(today).toContainText("미완료");
  await expect(page.locator(".hd-edit")).toHaveText("오늘 기록 수정");
  await expect(swipe).not.toHaveAttribute("data-record-effect", /.+/);
  await expect(page.locator("body")).not.toHaveAttribute("data-taps", /.+/);
  await openRecord(page);
  await expect(area).toHaveValue("오늘은 쉬었어요.");
  await expect(
    sheet.getByRole("button", { name: "미완료", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("V1.1 intermediate repetitions only tick the number, goal gets the burst", async ({
  page,
}) => {
  const { sheet, today, swipe } = await setup(page, "repeat");
  const plus = sheet.getByRole("button", { name: "기록 늘리기" });
  await expect(sheet.locator(".record-step")).toContainText("0회");
  await plus.click();
  await sheet.getByRole("button", { name: "기록 저장", exact: true }).click();
  await expect(swipe).toHaveAttribute("data-record-effect", "increment");
  await expect(today.locator(".hd-sparkles")).toHaveCount(0);
  await expect(page.locator("body")).not.toHaveAttribute("data-taps", /.+/);
  await openRecord(page);
  await expect(sheet.locator(".record-step")).toContainText("1회");
  await plus.click();
  await plus.click();
  await sheet.getByRole("button", { name: "수정 완료", exact: true }).click();
  await expect(swipe).toHaveAttribute("data-record-effect", "complete");
  await expect(swipe.locator(".hd-metric")).toContainText("3 / 3회");
  await expect(today.locator(".hd-sparkles i")).toHaveCount(3);
  await expect(page.locator("body")).toHaveAttribute("data-taps", "1");
});

test("V1.1 once per day goals preselect, reduced motion suppresses celebration", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { sheet, swipe, today } = await setup(page, "once");
  await expect(
    sheet.getByRole("button", { name: "실천 완료", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await sheet.getByRole("button", { name: "실천 완료하기" }).click();
  await expect(today).toContainText("완료");
  await expect(swipe.locator(".hd-metric")).toContainText("1 / 3회");
  await expect(page.locator("body")).not.toHaveAttribute("data-taps", /.+/);
  await expect(today.locator(".hd-sparkles")).toBeHidden();
});

test("V1.1 limit starts unknown and records an occurrence neutrally", async ({
  page,
}) => {
  const { sheet, swipe, today } = await setup(page, "limit");
  await expect(
    sheet.locator(".record-options [aria-pressed=true]"),
  ).toHaveCount(0);
  await sheet.getByRole("button", { name: "음주함", exact: true }).click();
  await sheet.getByRole("button", { name: "기록 저장", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(today).toContainText("음주");
  await expect(swipe).not.toHaveAttribute("data-record-effect", /.+/);
  await expect(page.locator("body")).not.toHaveAttribute("data-taps", /.+/);
});
