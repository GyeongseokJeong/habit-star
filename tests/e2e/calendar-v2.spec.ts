import { test, expect, type Page } from "@playwright/test";
import { openHome } from "./fixtures/open-home";
import { openRecap } from "./fixtures/open-recap";
import { readFile } from "node:fs/promises";
test.use({ timezoneId: "Asia/Seoul" });

const calendar = (page: Page) =>
  page.getByRole("tab", { name: "달력", exact: true }).click();
const choose = (page: Page) =>
  page.getByRole("button", { name: /습관 선택,/ }).click();
async function seed(page: Page, width: number) {
  await page.setViewportSize({ width, height: 840 });
  await page.clock.setFixedTime(new Date("2026-12-20T12:00:00+09:00"));
  await page.addInitScript(() => {
    const habits = Array.from({ length: 13 }, (_, i) => ({
      id: "id-" + i,
      title:
        i === 0
          ? "물 마시기"
          : i === 12
            ? "아주 길게 테스트하는 개인 습관 이름입니다"
            : "습관 " + i,
      icon: "🌱",
      timeGroup: "morning",
      alarmEnabled: false,
      completed: i === 0,
      rating: 0,
      memo: i === 0 ? "비공개 메모" : "",
    }));
    localStorage.setItem("byeolharu_v1_day", "2026-12-20");
    localStorage.setItem("byeolharu_v1_habits", JSON.stringify(habits));
    localStorage.setItem("byeolharu_v3_theme_mode", "dark");
    localStorage.setItem(
      "byeolharu_v1_history",
      JSON.stringify(
        Object.fromEntries(
          Array.from({ length: 15 }, (_, i) => [
            "2026-12-" + String(i + 1).padStart(2, "0"),
            habits.slice(0, 4).map((h, j) => ({ ...h, completed: j <= i % 4 })),
          ]),
        ),
      ),
    );
  });
  await openHome(page);
  await calendar(page);
}
for (const width of [320, 390, 430])
  test("filter, adjacent dates and clear " + width, async ({ page }, info) => {
    await seed(page, width);
    await expect(page.locator(".cal-recap")).not.toHaveAttribute("open", "");
    await expect(page.locator(".cal-v2 .day-tile.today")).toHaveCount(1);
    await expect(page.locator(".cal-v2 .weekday span").first()).toHaveText(
      "월",
    );
    await page.screenshot({
      path: info.outputPath("calendar.png"),
      fullPage: true,
    });
    await choose(page);
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("searchbox").fill("아주 길게");
    await dialog.getByRole("button", { name: /아주 길게/ }).click();
    await expect(page.locator(".cal-recap")).toHaveCount(0);
    await expect(page.locator(".cal-v2 .calendar-summary b")).toHaveText([
      "0일",
      "1일",
      "0%",
    ]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.getByRole("button", { name: "이전 달" }).click();
    await expect(page.locator(".cal-chip")).toContainText("아주 길게");
    await page.getByRole("button", { name: "이번 달로" }).click();
    await choose(page);
    await dialog.getByRole("button", { name: /물 마시기/ }).click();
    await page.locator(".day-tile.today").click();
    await expect(dialog.locator(".past-row")).toHaveCount(1);
    await expect(dialog).toContainText("비공개 메모");
    await expect(
      dialog.getByRole("button", { name: "다음 날" }),
    ).toBeDisabled();
    await dialog.getByRole("button", { name: "이전 날" }).click();
    await expect(dialog).toContainText("12월 19일");
    await expect(dialog).not.toContainText("비공개 메모");
    await dialog.getByRole("button", { name: "닫기" }).click();
    await page.getByRole("button", { name: "습관 필터 해제" }).click();
    await expect(page.locator(".cal-recap")).toBeVisible();
  });
test("download a 4:5 aggregate PNG without titles or memos", async ({
  page,
}, info) => {
  await seed(page, 390);
  await openRecap(page);
  await page.evaluate(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      document.body.dataset.drawn =
        (document.body.dataset.drawn ?? "") + args[0];
      draw.apply(this, args);
    };
  });
  await page.getByRole("button", { name: "월 결산 카드 만들기" }).click();
  const save = page.getByRole("button", { name: "이미지 저장" });
  await expect(save).toBeEnabled();
  const drawn = await page.locator("body").getAttribute("data-drawn");
  expect(drawn).toContain("2026년 12월");
  expect(drawn).not.toMatch(/물 마시기|개인 습관|비공개 메모/);
  await page
    .locator(".cal-share")
    .screenshot({ path: info.outputPath("card.png") });
  const download = page.waitForEvent("download");
  await save.click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("byeolharu-month-2026-12.png");
  const png = await readFile(await file.path());
  expect(png.readUInt32BE(16)).toBe(1080);
  expect(png.readUInt32BE(20)).toBe(1350);
});
test("goal and limit observations, then four-week review back to filtered calendar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00+09:00"));
  await openHome(page);
  for (const [title, mode] of [
    ["러닝", "주간 목표"],
    ["음주 줄이기", "주간 제한"],
  ]) {
    await page.locator(".add-button").click();
    const form = page.getByRole("dialog");
    await form.getByPlaceholder("예: 하루 10분 책 읽기").fill(title);
    await form.getByRole("button", { name: mode, exact: true }).click();
    await form.getByRole("button", { name: "새 습관 추가하기" }).click();
    await expect(form).toHaveCount(0);
    await page
      .locator("#weekly-habits .wh-card")
      .filter({ hasText: title })
      .locator(".wh-action")
      .click();
  }
  await calendar(page);
  await expect(page.locator(".calendar-summary b").nth(1)).toHaveText("1회");
  await expect(page.locator(".wh-dot")).toHaveCount(1);
  await choose(page);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /음주 줄이기/ })
    .click();
  await expect(page.locator(".cal-limited")).toHaveCount(1);
  await expect(page.locator(".cal-weeks button")).toHaveCount(5);
  await page.locator(".cal-weeks button:enabled").last().click();
  await expect(page.getByRole("dialog")).toContainText("기록 1회");
  await expect(page.getByRole("dialog")).not.toContainText("러닝");
  await page.getByRole("button", { name: "닫기", exact: true }).click();
  await page.clock.setFixedTime(new Date("2026-12-21T05:00:00+09:00"));
  await page.reload();
  await calendar(page);
  await page.locator(".cal-review-link").click();
  await expect(page.locator(".cal-trend [role=img]")).toHaveCount(7);
  await page.getByRole("button", { name: "주간 목표", exact: true }).click();
  await expect(page.locator(".wh-panel")).toContainText("최근 4주");
  await page
    .locator(".wh-card")
    .filter({ hasText: "러닝" })
    .getByRole("button", { name: /달력에서 보기/ })
    .click();
  await expect(page.locator(".cal-chip")).toContainText("러닝");
});

test("the calendar moves into the new year at the 05:00 record boundary", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2027-01-01T04:59:00+09:00"));
  await openHome(page);
  await calendar(page);
  await expect(page.locator(".cal-month")).toContainText("2026년 12월");
  await expect(page.locator('[aria-current="date"]')).toHaveText("31");
  await page.clock.setFixedTime(new Date("2027-01-01T05:00:00+09:00"));
  await page.reload();
  await calendar(page);
  await expect(page.locator(".cal-month")).toContainText("2027년 1월");
  await expect(page.locator('[aria-current="date"]')).toHaveText("1");
  await expect(page.getByRole("button", { name: "다음 달" })).toBeDisabled();
});

test("horizontal touch changes month, vertical motion preserves selection and review restores focus", async ({
  page,
}) => {
  await seed(page, 390);
  const grid = page.locator(".calendar-grid.days");
  async function gesture(x: number, y: number) {
    await grid.evaluate(
      (el, { x, y }) => {
        const point = (clientX: number, clientY: number) =>
          new Touch({ identifier: 1, target: el, clientX, clientY });
        el.dispatchEvent(
          new TouchEvent("touchstart", {
            bubbles: true,
            touches: [point(100, 100)],
          }),
        );
        el.dispatchEvent(
          new TouchEvent("touchend", {
            bubbles: true,
            changedTouches: [point(x, y)],
          }),
        );
      },
      { x, y },
    );
  }
  await gesture(172, 250);
  await expect(page.locator(".cal-month")).toContainText("12월");
  await gesture(200, 106);
  await expect(page.locator(".cal-month")).toContainText("11월");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.locator(".cal-review-link").click();
  await expect(
    page.getByRole("button", { name: "달력으로 돌아가기" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "달력으로 돌아가기" }).click();
  await expect(page.locator(".cal-review-link")).toBeFocused();
  await expect(page.locator(".cal-month")).toContainText("11월");
});
