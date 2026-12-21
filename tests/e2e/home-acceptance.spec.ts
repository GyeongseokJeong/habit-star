import { expect, test } from "@playwright/test";
import { openHome } from "./fixtures/open-home";

test.use({ timezoneId: "Asia/Seoul" });

test("new guest waits for the first dialog even if showModal runs after the hero is visible", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const show = HTMLDialogElement.prototype.showModal;
    HTMLDialogElement.prototype.showModal = function () {
      if (!this.matches(".constellation-first-choice")) return show.call(this);
      // Deliberately widen the gap between the React commit and the dialog effect.
      setTimeout(() => {
        if (this.isConnected && !this.open) show.call(this);
      }, 500);
    };
  });
  await openHome(page);
  await expect(page.locator(".constellation-first-choice")).toHaveCount(0, {
    timeout: 2000,
  });
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "나를 위한 새로운 습관" }),
  ).toBeVisible();
});

for (const [width, compact, dark] of [
  [320, true, true],
  [390, false, false],
  [430, false, true],
] as const) {
  test(`anytime goal and limit across Monday at 05:00, width ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 780 });
    await page.clock.setFixedTime(new Date("2026-12-20T22:00:00+09:00"));
    if (compact)
      await page.addInitScript(() =>
        localStorage.setItem("byeolharu_compact_view_v1", "1"),
      );
    await openHome(page);
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const tab = (name: string) =>
      page.getByRole("tab", { name, exact: true }).click();
    if (dark) await button("다크 모드로 전환").click();
    for (const [title, mode] of [
      ["매일 산책", "주간 목표"],
      ["야식 줄이기", "주간 제한"],
    ]) {
      await button("새 습관 추가").click();
      const form = page.getByRole("dialog");
      await form.getByPlaceholder("예: 하루 10분 책 읽기").fill(title);
      await button(mode).click();
      await button("언제든").click();
      await button("새 습관 추가하기").click();
      await expect(form).toHaveCount(0);
    }
    const weekly = page.locator("#weekly-habits");
    const action = (name: string) =>
      weekly
        .locator(".wh-card")
        .filter({ hasText: name })
        .locator(".wh-action");
    const folded = weekly.locator(".wh-today-toggle");
    await tab("저녁");
    await action("매일 산책").click();
    await expect(folded).toHaveAttribute("aria-expanded", "false");
    await action("야식 줄이기").click();
    await tab("아침");
    await expect(folded).toHaveText("오늘 실천한 습관 1개");
    await expect(action("야식 줄이기")).toHaveText("기록 취소");
    for (const time of ["04:59:59", "05:00:00"]) {
      await page.clock.setFixedTime(new Date("2026-12-21T" + time + "+09:00"));
      await page.reload();
      await tab("전체");
      const next = time === "05:00:00";
      await expect(folded).toHaveCount(next ? 0 : 1);
      await expect(action("매일 산책")).toHaveCount(next ? 1 : 0);
      await expect(action("야식 줄이기")).toHaveText(
        next ? "기록" : "기록 취소",
      );
      expect(
        await weekly.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);
    }
  });
}
