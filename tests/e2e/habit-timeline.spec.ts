import { openRecap } from "./fixtures/open-recap";
import { openHome } from "./fixtures/open-home";
import { expect, test, type Page } from "@playwright/test";

test.use({ timezoneId: "Asia/Seoul" });

const readingTitle = "잠들기 전에 나를 위해 읽는 마음에 남는 책 20분";

async function seed(page: Page, theme = "light") {
  await page.clock.setFixedTime(new Date("2026-11-28T12:00:00+09:00"));
  await page.addInitScript(({ title, theme }) => {
    const habit = (id: string, name: string, icon: string, rating = 4) => ({
      id, title: name, icon, timeGroup: "morning", alarmEnabled: false, completed: true, rating, memo: "",
    });
    const reading = habit("reading", title, "📖");
    const duplicate = habit("duplicate", title, "📚");
    const water = habit("water", "물 마시기", "💧", 0);
    const empty = { ...habit("empty", "기록 없는 습관", "🌱", 0), completed: false };
    const retired = habit("retired", "이전 산책", "🚶");
    const history: Record<string, unknown[]> = {
      "2026-11-27": [{ ...reading, memo: "첫째 줄\n둘째 줄" }, water],
      "2026-11-25": [{ ...reading, rating: 0 }, duplicate],
      "2026-11-24": [{ ...reading, completed: false, rating: 0, memo: "메모만 남긴 날" }],
      "2026-11-23": [{ ...reading, completed: false, rating: 0 }],
      "2026-10-31": [{ ...reading, title: "이전 독서 이름", memo: "지난달 메모" }, retired],
      "2026-11-29": [{ ...reading, memo: "미래 기록" }],
    };
    // More than one bounded page, with a gap for empty-month entry.
    for (let day = 1; day <= 31; day++) history[`2026-08-${String(day).padStart(2, "0")}`] = [reading];
    for (let day = 1; day <= 31; day++) history[`2026-07-${String(day).padStart(2, "0")}`] = [reading];
    localStorage.setItem("byeolharu_v1_day", "2026-11-28");
    localStorage.setItem("byeolharu_v1_habits", JSON.stringify([{ ...reading, memo: "오늘의 메모" }, duplicate, water, empty]));
    localStorage.setItem("byeolharu_v1_history", JSON.stringify(history));
    localStorage.setItem("byeolharu_v3_theme_mode", theme);
  }, { title: readingTitle, theme });
  await openHome(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
  await expect(page.locator(".byeolharu")).toHaveClass(new RegExp(`(?:^| )${theme}(?: |$)`));
  await page.locator("#home-review").click();
  await page.locator("#tab-matrix").click();
  await openRecap(page);
}

async function localState(page: Page) {
  return page.evaluate(() => new Promise<string>((resolve, reject) => {
    const request = indexedDB.open("byeolharu-v2", 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const get = db.transaction("scopes", "readonly").objectStore("scopes").get("guest");
      get.onsuccess = () => { db.close(); resolve(JSON.stringify(get.result)); };
      get.onerror = () => { db.close(); reject(get.error); };
    };
  }));
}

for (const width of [320, 390, 430]) {
  for (const theme of ["light", "dark"]) {
    test(`timeline reads actual records and restores calendar at ${width}px / ${theme}`, async ({ page, context }) => {
      await page.setViewportSize({ width, height: 844 });
      await seed(page, theme);
      const stateBefore = await localState(page);
      expect(stateBefore).toBeTruthy();
      await context.setOffline(true);
      await openRecap(page);
      const row = page.getByRole("button", { name: `${readingTitle} 3회, 습관별 기록 보기`, exact: true });
      await row.scrollIntoViewIfNeeded();
      const scroll = await page.evaluate(() => window.scrollY);
      await row.click();
      await expect(page.getByRole("heading", { name: "습관별 기록", exact: true })).toBeVisible();
      const timeline = page.locator(".habit-timeline");
      const records = timeline.locator(".habit-timeline-record");
      await expect(records).toHaveCount(40);
      await expect(records.first()).toContainText("오늘의 메모");
      await expect(records.nth(1)).toContainText("실천 완료");
      await expect(timeline.locator(".habit-timeline-rating")).toHaveCount(0);
      await expect(records.nth(1).locator(".habit-timeline-memo")).toHaveText("첫째 줄\n둘째 줄");
      await expect(records.nth(2)).toContainText("실천 완료");
      await expect(records.nth(3)).toContainText("메모 기록");
      await expect(timeline.locator('time[datetime="2026-11-23"], time[datetime="2026-11-29"]')).toHaveCount(0);
      await expect(timeline.getByText("미래 기록")).toHaveCount(0);
      await expect(timeline.getByRole("heading", { name: "2026년 11월" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await timeline.getByRole("button", { name: "이전 기록 더 보기" }).click();
      await expect(records).toHaveCount(67);
      await expect(timeline.getByRole("button", { name: "이전 기록 더 보기" })).toHaveCount(0);
      await timeline.getByRole("button", { name: `기록을 볼 습관: ${readingTitle}` }).click();
      const sheet = page.getByRole("dialog", { name: "기록을 볼 습관" });
      const current = sheet.getByRole("region", { name: "현재 습관" });
      await expect(current.getByRole("button", { name: /같은 이름/ })).toHaveCount(2);
      await expect(sheet.getByText("기록 없는 습관")).toHaveCount(0);
      await expect(sheet.getByRole("region", { name: "이전 습관" }).getByRole("button", { name: "이전 산책" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
      await expect(timeline.getByRole("button", { name: `기록을 볼 습관: ${readingTitle}` })).toBeFocused();
      await timeline.getByRole("button", { name: "달력으로 돌아가기" }).click();
      await expect(row).toBeFocused();
      expect(Math.abs(await page.evaluate(() => window.scrollY) - scroll)).toBeLessThanOrEqual(2);
      await expect(page.getByRole("region", { name: "11월의 발자취" })).toBeVisible();
      expect(await localState(page)).toBe(stateBefore);
    });
  }
}

test("older calendar anchors the history, picker switches to archived or distinct same-name habit, and empty months still link", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page);
  await page.getByRole("button", { name: "이전 달" }).click();
  await openRecap(page);
  await page.getByRole("button", { name: /이전 독서 이름.*습관별 기록 보기/ }).click();
  const timeline = page.locator(".habit-timeline");
  await expect(timeline.getByRole("heading", { name: "2026년 10월" })).toBeVisible();
  await expect(timeline.getByRole("heading", { name: "2026년 11월" })).toHaveCount(0);
  await expect(timeline.getByText("지난달 메모")).toBeVisible();
  await timeline.getByRole("button", { name: "최근 기록 보기" }).click();
  await expect(timeline.getByRole("heading", { name: "2026년 11월" })).toBeVisible();
  await timeline.getByRole("button", { name: `기록을 볼 습관: ${readingTitle}` }).click();
  const sheet = page.getByRole("dialog", { name: "기록을 볼 습관" });
  await sheet.locator('button[aria-pressed="false"]').filter({ hasText: "같은 이름" }).click();
  await expect(timeline.locator(".habit-timeline-record")).toHaveCount(2);
  await timeline.getByRole("button", { name: `기록을 볼 습관: ${readingTitle}` }).click();
  await sheet.getByRole("button", { name: "이전 산책" }).click();
  await expect(timeline.locator(".habit-timeline-archived")).toHaveText("이전 습관");
  await expect(timeline.locator(".habit-timeline-record")).toHaveCount(1);
  await timeline.getByRole("button", { name: "달력으로 돌아가기" }).click();
  await expect(page.getByRole("region", { name: "10월의 발자취" })).toBeVisible();
  await page.getByRole("button", { name: "이전 달" }).click();
  await openRecap(page);
  const september = page.getByRole("region", { name: "9월의 발자취" });
  await expect(september).toContainText("총 0회 실천");
  const link = september.getByRole("button", { name: "습관별 기록 보기", exact: true });
  await link.click();
  await sheet.getByRole("button", { name: "이전 산책" }).click();
  await expect(timeline.getByRole("heading", { name: "2026년 10월" })).toBeVisible();
  await timeline.getByRole("button", { name: "달력으로 돌아가기" }).click();
  await expect(link).toBeFocused();
  await expect(september).toBeVisible();
});

test("untouched demo has no timeline entry", async ({ page }) => {
  await openHome(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
  await page.locator("#home-review").click();
  await page.locator("#tab-matrix").click();
  await openRecap(page);
  await expect(page.locator(".monthly-footprint")).toContainText("총 0회 실천");
  await expect(page.locator(".monthly-footprint").getByRole("button")).toHaveCount(0);
});
