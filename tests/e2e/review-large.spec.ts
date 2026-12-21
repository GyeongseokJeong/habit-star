import { test, expect, type Page } from "@playwright/test";
import { openHome } from "./fixtures/open-home";
test.use({ timezoneId: "Asia/Seoul" });
async function loadHabits(page: Page, daily: number, weekly: number) {
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00+09:00"));
  await page.setViewportSize({ width: 320, height: 720 });
  await page.addInitScript((count) => {
    if (localStorage.getItem("fixture")) return;
    localStorage.setItem("fixture", "1");
    const habits = Array.from({ length: count }, (_, i) => ({
      id: "h" + i,
      title: "물 마시기 " + (i + 1),
      icon: "💧",
      timeGroup: "morning",
      alarmEnabled: false,
      completed: false,
      rating: 0,
      memo: "",
    }));
    localStorage.setItem("byeolharu_v1_habits", JSON.stringify(habits));
    localStorage.setItem("byeolharu_v1_day", "2026-12-14");
  }, daily);
  await openHome(page);
  await page.evaluate(async (count) => {
    const db = await new Promise<IDBDatabase>((r) => {
      const req = indexedDB.open("byeolharu-v2");
      req.onsuccess = () => r(req.result);
    });
    const tx = db.transaction("scopes", "readwrite"),
      store = tx.objectStore("scopes"),
      req = store.get("guest");
    req.onsuccess = () => {
      const state = req.result,
        day = "2026-12-14",
        row = state.entities["days:" + day + ":" + day];
      row.data.weeklyV1 = Object.fromEntries(
        Array.from({ length: count }, (_, i) => {
          const id = crypto.randomUUID(),
            habit = crypto.randomUUID();
          return [
            id,
            {
              id,
              habit,
              seq: i + 1,
              type: "define",
              day,
              at: day + "T03:00:00Z",
              zone: "Asia/Seoul",
              settings: {
                id: habit,
                title: "운동 " + (i + 1),
                icon: "👟",
                timeGroup: "day",
                alarmEnabled: false,
              },
              rule: { mode: i < 3 ? "limit" : "goal", n: 2, once: false },
            },
          ];
        }),
      );
      store.put(state, "guest");
    };
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = reject;
    });
    db.close();
  }, weekly);
  await page.clock.setFixedTime(new Date("2026-12-21T12:00:00+09:00"));
  await page.reload();
  await page.locator("#tab-all").click();
}
for (const [daily, weekly] of [
  [2, 1],
  [10, 2],
  [20, 10],
  [40, 20],
]) {
  test(
    "V4.5.1 fixture " + (daily + weekly) + " habits, text 130%, record Monday",
    async ({ page }, info) => {
      await loadHabits(page, daily, weekly);
      await page.addStyleTag({ content: "html{font-size:130%!important}" });
      const fits = async () =>
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      await expect(page.locator(".wh-card")).toHaveCount(weekly);
      await expect(page.locator(".home-fold")).toHaveCount(0);
      await expect(page.locator(".routine-heading small")).toHaveText(daily + "개 남음");
      await page.locator(".metrics button").last().click();
      await expect(page.locator(".wh-heading")).toBeInViewport();
      await expect(page.locator("#daily-habits .habit-card")).toHaveCount(daily);
      await page.locator(".metrics button").first().click();
      await expect(page.locator("#daily-habits .habit-card").first()).toBeInViewport();
      await fits();
      await page.locator("#home-review").click();
      await expect(page.locator(".rv-period")).toContainText("12.21");
      await expect(page.locator(".rv-graph button:disabled")).toHaveCount(6);
      await expect(page.locator(".rv-graph")).toContainText(
        daily + "회 중 0회",
      );
      await expect(page.locator(".rv-progress")).toHaveCount(
        Math.min(weekly, 2),
      );
      await expect(page.getByLabel("주간 습관 전체보기")).toHaveCount(
        weekly > 2 ? 1 : 0,
      );
      await expect(page.getByLabel("일일 습관 전체보기")).toHaveCount(
        daily > 4 ? 1 : 0,
      );
      await fits();
      await page.screenshot({
        path: info.outputPath("habits.png"),
        fullPage: true,
      });
      if (daily > 4) {
        await page.getByLabel("일일 습관 전체보기").click();
        await page.getByLabel("습관 검색").fill("물 마시기 " + daily);
        await expect(page.locator(".rv-graph")).toContainText("1회 중 0회");
        await page.getByLabel("고정한 습관만").click();
        await expect(page.locator(".rv-panel")).toContainText("고정해 보세요");
        await page.getByLabel("고정한 습관만").click();
      }
      await page.getByRole("button", { name: "이전 주", exact: true }).click();
      await expect(page.locator(".rv-period")).toContainText("12.14");
      await fits();
      await page.locator(".rv-graph button").last().click();
      await page.locator("button.rv-row").first().click();
      await expect(page.getByText("이날은 예정된 기록이 없어요")).toBeVisible();
      await expect(page.locator(".rv-days [aria-pressed=true]")).toContainText(
        "20",
      );
      await page.getByLabel("다음 주", { exact: true }).click();
      await page.getByText("21일 기록 수정").click();
      const sheet = page.getByRole("dialog", { name: "기록 수정" });
      await sheet.getByLabel("기록 늘리기").click();
      await sheet.getByRole("button", { name: "저장" }).click();
      await expect(sheet).toHaveCount(0);
      await fits();
      await page.getByLabel("뒤로 가기").click();
      await page.getByRole("button", { name: "다음 주", exact: true }).click();
      if (daily > 4) {
        await page.getByLabel("뒤로 가기").click();
        await page.getByLabel("일일 습관 전체보기").click();
        await expect(page.getByLabel("습관 검색")).toHaveValue(
          "물 마시기 " + daily,
        );
      }
    },
  );
}
test("40 daily + 20 weekly: switch, search, pin, return, correct and reopen", async ({
  page,
}, info) => {
  await loadHabits(page, 40, 20);
  await expect(page.locator(".wh-card")).toHaveCount(20);
  await expect(page.locator(".normal-habit-list")).toHaveCount(1);
  await expect(page.locator(".metrics")).toContainText(/0\s*\/\s*17/);
  await page.locator("#home-review").click();
  await page.locator("#cal-review").click();
  await expect(page.locator("button.rv-row")).toHaveCount(4);
  await expect(page.locator(".rv-week:not(.rv-dates)")).toHaveCount(2);
  await expect(page.locator(".rv-chip")).toContainText("3");
  await page.screenshot({
    path: info.outputPath("summary.png"),
    fullPage: true,
  });
  await page.getByLabel("일일 습관 전체보기").click();
  await page.getByLabel("습관 검색").fill("마시기 40");
  await page.locator("button.rv-row").click();
  await page.getByLabel("상단에 고정").click();
  await page.getByLabel("뒤로 가기").click();
  await expect(page.getByLabel("습관 검색")).toHaveValue("마시기 40");
  await page.getByLabel("뒤로 가기").click();
  await expect(page.locator("button.rv-row").first()).toContainText("40");
  await page.getByText("최근 4주 비교 ›").click();
  await expect(page.locator(".rv-name")).toHaveCount(20);
  await page.getByLabel("습관 검색").fill("운동 20");
  await expect(page.locator(".rv-name")).toHaveCount(1);
  await page.locator(".rv-filters").getByText("제한").click();
  await expect(page.locator(".rv-name")).toHaveCount(0);
  await page.locator(".rv-filters").getByText("목표").click();
  await page.locator(".rv-name").click();
  await page.getByLabel("뒤로 가기").click();
  await expect(page.getByLabel("습관 검색")).toHaveValue("운동 20");
  await page.getByLabel("뒤로 가기").click();
  await page.getByLabel("이전 주", { exact: true }).click();
  await expect(page.locator(".rv-period")).toContainText("12.14");
  await page.getByLabel("주간 습관 전체보기").click();
  await page.getByLabel("습관 검색").fill("운동 20");
  await page.locator(".rv-name").click();
  const next = page.getByLabel("다음 4주");
  await expect(next).toBeEnabled();
  await page.getByLabel("이전 4주").click();
  await next.click();
  await expect(next).toBeEnabled();
  await expect(page.locator(".rv-bars button").last()).toContainText("12.14");
  await page.getByText("20일 기록 수정").click();
  await page.getByLabel("기록 늘리기").click();
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await expect(page.locator(".rv-days [aria-pressed=true]")).toContainText(
    "1회",
  );
  await page.getByLabel("뒤로 가기").click();
  await page.getByLabel("뒤로 가기").click();
  await page.locator(".rv-chip").click();
  await expect(page.locator(".rv-name")).toHaveCount(3);
  await page.getByText(/지난주 제한 기록 확인하기/).click();
  await expect(page.getByRole("checkbox")).toHaveCount(3);
  await page.getByRole("dialog").getByLabel("닫기").click();
  await page.getByLabel("뒤로 가기").click();
  await page.getByLabel("홈으로 돌아가기").click();
  await expect(page.locator(".wh-card")).toHaveCount(20);
  await page.locator("#home-review").click();
  await expect(page.locator("#cal-review")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
