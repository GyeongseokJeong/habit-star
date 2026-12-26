import { backHome, openRecord } from "./fixtures/detail";
import { previousInstall } from "./fixtures/previous-install";
import { expect, test } from "@playwright/test";
import { openHome } from "./fixtures/open-home";

test.use({ timezoneId: "Asia/Seoul" });

for (const compact of [false, true]) {
  test(`V3.1 ${compact ? "compact" : "normal"} keeps weekly progress separate from today's check`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: compact ? 320 : 390, height: 740 });
    await page.clock.setFixedTime(new Date("2026-12-15T12:00:00+09:00"));
    if (compact)
      await page.addInitScript(() =>
        localStorage.setItem("byeolharu_compact_view_v1", "1"),
      );
    await previousInstall(page);
    if (compact)
      await page.getByRole("button", { name: "다크 모드로 전환" }).click();
    const all = page.getByRole("tab", { name: "전체", exact: true });
    await all.click();
    const art = page.locator("img.starlit-art");
    await expect(art).toHaveCSS("object-fit", "contain");
    const size = (await page.locator(compact ? ".starlit-card" : ".starlit-hero").boundingBox())!;
    expect(
      Math.abs(size.height - (compact ? size.width * 4 / 13 : 150)),
    ).toBeLessThan(1);
    await expect(page.locator(".routine-heading h2 > span")).toHaveCount(0);
    await expect(page.locator(".add-button")).toHaveAccessibleName("새 습관 추가");
    await expect(page.locator(".add-button svg")).toBeVisible();
    const daily = page.locator(".completed-list");
    const dailyToggle = page.getByRole("button", { name: "완료한 습관 1개" });
    await expect(dailyToggle).toHaveAttribute("aria-expanded", "false");
    await dailyToggle.click();
    await daily.locator(".daily-check").click();
    await expect(dailyToggle).toHaveCount(0);
    await page.getByRole("button", { name: "실행 취소" }).click();
    await dailyToggle.click();
    await expect(daily.locator(".daily-check")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(
      daily.locator(compact ? ".compact-habit-status" : ".home-rating"),
    ).toHaveCount(0);
    await dailyToggle.click();
    for (const [title, mode] of [
      ["운동하기", "주간 목표"],
      ["음주 줄이기", "주간 제한"],
    ]) {
      await page.locator(".add-button").click();
      const form = page.getByRole("dialog");
      await form.getByPlaceholder("예: 하루 10분 책 읽기").fill(title);
      await form.getByRole("button", { name: mode, exact: true }).click();
      await form.getByRole("button", { name: "새 습관 추가하기" }).click();
      await expect(form).toHaveCount(0);
    }
    const section = page.locator(".wh-section");
    await expect(section.locator(".wh-heading .home-icon-action")).toHaveAccessibleName("이번 주 현황");
    await expect(section.locator(".wh-heading .home-icon-action svg")).toBeVisible();
    const cards = section.locator(".wh-card");
    const buttons = cards.locator(".wh-action");
    const goalRow = section.locator('[data-mode="goal"]');
    const limitRow = section.locator('[data-mode="limit"]');
    const goal = goalRow.locator(".wh-action"), limit = limitRow.locator(".wh-action");
    await expect(section).not.toContainText("평가해요");
    await expect(limitRow).toContainText("첫 주는 기록만");
    await expect(limit).toHaveAccessibleDescription(/첫 주는 기록만/);
    await expect(goalRow).not.toContainText("첫 주는 기록만");
    await expect(cards.locator(".wh-badge")).toHaveText(["제한"]);
    await expect(buttons).toHaveText(["", "음주 기록"]);
    await expect(cards.locator("progress")).toHaveCount(compact ? 0 : 1);
    expect(
      await buttons.evaluateAll((nodes) =>
        nodes.every((node) => {
          const rect = node.getBoundingClientRect();
          return (
            rect.height >= 44 &&
            rect.width >= 44 &&
            getComputedStyle(node).backgroundColor ===
              getComputedStyle(nodes[0]).backgroundColor
          );
        }),
      ),
    ).toBe(true);
    await goal.click();
    await expect(goal).toHaveAttribute("aria-pressed", "true");
    await limit.click();
    await expect(limit).toHaveText("기록 취소");
    const notice = page.locator(".home-undo");
    await expect(notice).toBeVisible();
    const bar = (await notice.boundingBox())!;
    const button = (await limit.boundingBox())!;
    expect(bar.y).toBeGreaterThanOrEqual(button.y + button.height);
    expect(bar.y).toBeGreaterThan(500);
    await section.locator(".wh-today-toggle").click();
    await expect(goalRow.locator("em")).toHaveText("2회 남음");
    await expect(limitRow.locator("em")).toHaveText("최대 2일");
    await limitRow.locator(".wh-name").click();
    await expect(page.locator(".weekly-reflection")).toContainText("주간 평가는 12.21(월) 오전 5시부터 시작해요.");
    await page.getByLabel("뒤로 가기").click();
    await section.locator(".wh-today-toggle").click();
    await goalRow.locator(".wh-name").click();
    await page.getByRole("button",{name:"오늘 기록 수정"}).click();
    await expect(page.locator(".wh-stars")).toHaveCount(0);
    await page.getByRole("dialog").getByRole("textbox").fill("걷기");
    await page.getByRole("button", { name: "메모 저장",exact:true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByLabel("뒤로 가기").click();
    await section.locator(".wh-today-toggle").click();
    await goal.click();
    await expect(goal).toHaveAttribute("aria-pressed", "false");
    await page.getByRole("button", { name: "실행 취소" }).click();
    await section.locator(".wh-today-toggle").click();
    await expect(goal).toHaveAttribute("aria-pressed", "true");
    await goalRow.locator(".wh-name").click();
    await page.getByRole("button",{name:"오늘 기록 수정"}).click();
    await expect(page.getByRole("button", { name: /^[1-5]점$/ })).toHaveCount(0);
    await expect(page.getByRole("dialog").getByRole("textbox")).toHaveValue(
      "걷기",
    );
    for (const day of [16, 17, 21]) {
      await page.clock.setFixedTime(new Date(`2026-12-${day}T05:00:00+09:00`));
      await page.reload();
      await all.click();
      await expect(buttons).toHaveText(["", "음주 기록"]);
      if (day === 21) {
        await expect(limitRow).not.toContainText("첫 주는 기록만");
        await expect(limit).not.toHaveAccessibleDescription(/첫 주는 기록만/);
        await expect(cards.locator("b")).toHaveText(["0", "0"]);
        await expect(section.locator(".wh-call")).toHaveCount(0);
      } else {
        await goal.click();
        await limit.click();
        await section.locator(day === 17 ? ".wh-achieved-toggle" : ".wh-today-toggle").click();
        await expect(goalRow.locator("em")).toHaveText(day === 16 ? "1회 남음" : "목표 달성");
        await expect(limitRow.locator("em")).toHaveText(day === 16 ? "한도 도달" : "1일 초과");
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
  });
}

test("a failed recheck keeps the prior rating and memo for the next save", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-12-15T12:00:00+09:00"));
  await page.addInitScript(() => {
    localStorage.setItem("byeolharu_v1_day", "2026-12-15");
    localStorage.setItem("byeolharu_v1_habits", JSON.stringify([{
      id: "11111111-1111-4111-8111-111111111111", title: "미온수 한 잔 & 영양제",
      icon: "💧", timeGroup: "morning", completed: true, alarmEnabled: false, rating: 5, memo: "이전 메모",
    }]));
  });
  const savedRating = () => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("byeolharu-v2");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    try {
      return await new Promise<number | undefined>((resolve, reject) => {
        const req = db.transaction("scopes").objectStore("scopes").get("guest");
        req.onsuccess = () => {
          const rows = Object.values(req.result?.entities ?? {}) as { kind:string;data:{rating:number;title:string} }[];
          resolve(rows.find(e => e.kind === "habit_entries" && e.data.title === "미온수 한 잔 & 영양제")?.data.rating);
        };
        req.onerror = () => reject(req.error);
      });
    } finally { db.close(); }
  });
  await openHome(page);
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await page.getByRole("button", { name: "완료한 습관 1개", exact: true }).click();
  const card = page
    .locator(".habit-card")
    .filter({ hasText: "미온수 한 잔 & 영양제" });
  const check = card.locator(".daily-check");
  await card.locator(".card-content").click();
  await openRecord(page);
  await expect(page.getByRole("dialog").getByRole("button", { name: /[1-5]점/ })).toHaveCount(0);
  const memo = "메모만 수정";
  await page.getByRole("dialog").getByRole("textbox").fill(memo);
  await page.getByRole("button", {name:"메모 저장",exact:true}).click();
  await backHome(page);
  await expect(card.locator(".card-content p")).toHaveText(memo);
  await expect.poll(savedRating).toBe(5);
  await check.click();
  await expect(page.locator(".normal-done-toggle")).toHaveCount(0);
  await expect(check).toHaveAttribute("aria-pressed", "false");
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    Object.defineProperty(IDBObjectStore.prototype, "put", {
      configurable: true,
      value: function (...args: Parameters<IDBObjectStore["put"]>) {
        const entities = args[0]?.entities as
          | Record<
              string,
              {
                kind: string;
                data: { title?: string; rating?: number; completed?: boolean };
              }
            >
          | undefined;
        if (
          this.name === "scopes" &&
          Object.values(entities ?? {}).some(
            (e) =>
              e.kind === "habit_entries" &&
              e.data.title === "미온수 한 잔 & 영양제" &&
              e.data.completed &&
              e.data.rating === 5,
          )
        ) {
          Object.defineProperty(IDBObjectStore.prototype, "put", {
            configurable: true,
            writable: true,
            value: original,
          });
          throw new DOMException(
            "Simulated quota failure",
            "QuotaExceededError",
          );
        }
        return Reflect.apply(original, this, args);
      },
    });
  });
  await check.click();
  await expect(page.locator('.sync-notice[role="alert"]')).toBeVisible();
  await expect(check).toHaveAttribute("aria-pressed", "false");
  await page.waitForTimeout(400);
  await check.click();
  await expect(page.locator(".sync-notice")).toHaveCount(0);
  await expect.poll(savedRating).toBe(5);
  await page.reload();
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await expect.poll(savedRating).toBe(5);
  await page.getByRole("button", { name: "완료한 습관 1개", exact: true }).click();
  await expect(card.locator(".card-content p")).toHaveText(memo);
});
