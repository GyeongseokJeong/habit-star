import { openHome } from "./fixtures/open-home";
import { expect, test } from "@playwright/test";

test.use({ timezoneId: "Asia/Seoul" });

async function seedMissedHabit(page: import("@playwright/test").Page) {
  // A visible React button is not proof the asynchronous guest repository
  // initialized. Never open an absent IDB here: opening it first would create
  // an empty v1 database and prevent the app's schema upgrade from running.
  await expect.poll(async () => page.evaluate(async () => {
    const databases = await indexedDB.databases();
    if (!databases.some((entry) => entry.name === "byeolharu-v2")) return false;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("byeolharu-v2");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      if (!db.objectStoreNames.contains("scopes")) return false;
      const request = db.transaction("scopes", "readonly").objectStore("scopes").get("guest");
      const guest = await new Promise<unknown>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return Boolean(guest);
    } finally {
      db.close();
    }
  }), { message: "wait for the app to initialize the guest IndexedDB store" }).toBe(true);

  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("byeolharu-v2");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const tx = db.transaction("scopes", "readwrite");
      const store = tx.objectStore("scopes");
      const state = await new Promise<{ entities: Record<string, unknown> }>((resolve, reject) => {
        const request = store.get("guest");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const id = "v41-fixture-missed-habit";
      const data = {
        title: "V4.1 물 마시기", icon: "💧", timeGroup: "morning",
        repeatDays: [0, 1, 2, 3, 4, 5, 6], alarmEnabled: false,
        position: 999, scheduledTime: null,
      };
      state.entities[`habits::${id}`] = {
        key: `habits::${id}`, kind: "habits", id, day: "", data,
        version: 1, deleted: false,
      };
      for (let dayNumber = 14; dayNumber <= 20; dayNumber++) {
        const day = `2026-11-${dayNumber}`;
        const dayKey = `days:${day}:${day}`;
        state.entities[dayKey] = {
          key: dayKey, kind: "days", id: day, day,
          data: { timezone: "Asia/Seoul" }, version: 1, deleted: false,
        };
        const key = `habit_entries:${day}:${id}`;
        state.entities[key] = {
          key, kind: "habit_entries", id, day,
          data: { ...data, completed: false, rating: 0, memo: "" },
          version: 1, deleted: false,
        };
      }
      store.put(state, "guest");
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  });
  await page.reload();
}

for (const width of [320, 390, 430]) {
  for (const theme of ["light", "dark"] as const) {
    test(`V4.5.1 reflection keeps selected date, locks prior records and saves yesterday at ${width}px in ${theme}`, async ({ page }) => {
      await page.clock.setFixedTime(new Date("2026-11-20T12:00:00+09:00"));
      await page.setViewportSize({ width, height: 844 });
      await page.addInitScript(mode => localStorage.setItem("byeolharu_v3_theme_mode", mode), theme);
      await openHome(page);
      await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
      await seedMissedHabit(page);
      await expect(page.locator(".byeolharu")).toHaveClass(new RegExp(`\\b${theme}\\b`));
      await page.locator("#home-review").click();
      await page.locator("#cal-review").click();
      const row = page.locator("button.rv-row").first();
      await expect(row).toContainText("0%");
      await expect(page.locator(".rv-graph .rv-track")).toHaveCount(7);
      const centers = (selector: string) => page.locator(selector).evaluateAll(nodes =>
        nodes.map(node => {
          const box = node.getBoundingClientRect();
          return box.x + box.width / 2;
        }),
      );
      const days = await centers(".rv-graph .rv-track");
      const marks = await centers("button.rv-row .rv-dot");
      expect(marks).toHaveLength(7);
      days.forEach((x, i) => expect(Math.abs(x - marks[i])).toBeLessThan(1));
      await expect(page.locator(".rv-key")).toHaveCSS("font-size", "13px");
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await page.locator(".rv-graph button").nth(1).click();
      await row.click();
      await expect(page.locator(".rv-days [aria-pressed=true]")).toContainText("17");
      await expect(page.locator(".hd-sky")).toContainText("7일");
      await page.screenshot({path:test.info().outputPath("detail.png"), fullPage:true});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      await expect(page.locator(".rv-days [aria-current=date]")).toContainText("20");
      await expect(page.locator(".rv-bars")).toHaveCount(0);
      const recent = page.getByRole("button", {name:"최근 2주"});
      await recent.click();
      await expect(page.locator(".hd-week")).toHaveCount(2);
      await expect(page.locator(".hd-week").last()).toContainText("미달성");
      await page.keyboard.press("Escape");
      await expect(recent).toBeFocused();
      await expect(page.getByText("수정 기간이 지났어요")).toBeVisible();
      await page.getByLabel("11.19 기록 보기").click();
      const edit=page.getByRole("button",{name:"19일 기록하기"});
      expect((await edit.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await edit.click();
      const sheet=page.getByRole("dialog",{name:"19일 기록하기"});
      await expect(sheet).toBeVisible();
      await sheet.getByRole("button",{name:"실천 완료",exact:true}).click();
      await expect(sheet.locator(".rv-credit")).toContainText("0 → 1점");
      await sheet.getByRole("button",{name:"실천 완료하기",exact:true}).click();
      await expect(sheet).toHaveCount(0);
      await page.getByLabel("뒤로 가기").click();
      await expect(row).toContainText("미완료"); await page.locator(".rv-graph button").nth(1).click(); await expect(row).toContainText("20%");
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    });
  }
}

for (const width of [320, 390, 430]) {
  for (const theme of ["light", "dark"] as const) {
    test(`V4.2 reflection footer reaches viewport bottom at ${width}px in ${theme}`, async ({ page }) => {
      await page.clock.setFixedTime(new Date("2026-11-20T12:00:00+09:00"));
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(mode => localStorage.setItem("byeolharu_v3_theme_mode", mode), theme);
      await openHome(page);
      await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
      await expect(page.locator(".byeolharu")).toHaveClass(new RegExp(`\\b${theme}\\b`));
      await page.locator("#home-review").click();
      await page.locator("#cal-review").click();
      const footer = page.locator("footer.closing-footer--reflection");
      await expect(footer).toBeVisible();
      const placement = await page.evaluate(() => ({
        bottom: document.querySelector("footer.closing-footer--reflection")!.getBoundingClientRect().bottom,
        viewport: window.innerHeight,
        document: document.documentElement.scrollHeight,
        container: document.querySelector(".byeolharu")!.classList.contains("reflection-layout"),
      }));
      expect(placement.container).toBe(true);
      // Section includes 16px of intrinsic bottom breathing room, not a large void.
      expect(placement.bottom).toBeGreaterThanOrEqual(placement.viewport - 45);
      expect(placement.bottom).toBeLessThanOrEqual(placement.viewport + 2);
      expect(placement.document).toBeLessThanOrEqual(placement.viewport + 2);

      await page.locator("#tab-matrix").click();
      await expect(page.locator(".byeolharu")).toHaveClass(/reflection-layout/);
      await expect(page.getByRole("tab", { name: "달력", exact: true })).toBeVisible();
    });
  }
}

test("V4.2 small viewport scrolls to footer after the habit card without overlap", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-20T12:00:00+09:00"));
  await page.setViewportSize({ width: 320, height: 420 });
  await openHome(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
  await seedMissedHabit(page);
  await page.locator("#home-review").click();
  await page.locator("#cal-review").click();
  await expect(page.locator("button.rv-row")).toHaveCount(1);
  const bounds = await page.evaluate(() => ({
    cardBottom: document.querySelector("button.rv-row")!.getBoundingClientRect().bottom,
    footerTop: document.querySelector("footer.closing-footer--reflection")!.getBoundingClientRect().top,
    viewport: window.innerHeight,
    document: document.documentElement.scrollHeight,
    overflowX: document.documentElement.scrollWidth > window.innerWidth,
  }));
  // Adjacent blocks may share an exact pixel boundary without overlapping.
  expect(bounds.footerTop).toBeGreaterThanOrEqual(bounds.cardBottom);
  expect(bounds.document).toBeGreaterThan(bounds.viewport);
  expect(bounds.overflowX).toBe(false);

  await page.locator("footer.closing-footer--reflection").scrollIntoViewIfNeeded();
  await expect(page.locator("footer.closing-footer--reflection")).toBeVisible();
  await page.locator("button.rv-row").click();
  await expect(page.getByRole("heading", { name: "습관 상세" })).toBeVisible();
});

/* V4.4: the same SVG, dusk palette, and responsive silhouette as home. */
for (const width of [320, 390, 430]) {
  for (const theme of ["light", "dark"] as const) {
    test(`V4.5.1 reflection shares home sunset and stays 122px at ${width}px in ${theme}`, async ({ page }) => {
      await page.clock.setFixedTime(new Date("2026-11-20T12:00:00+09:00"));
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript(mode => localStorage.setItem("byeolharu_v3_theme_mode", mode), theme);
      await openHome(page);
      await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
      await expect(page.locator(".byeolharu")).toHaveClass(new RegExp(`\\b${theme}\\b`));
      await page.getByRole("tab", { name: "전체", exact: true }).click();
      const home = page.locator("footer.closing-footer:not(.closing-footer--reflection)");
      await expect(home).toBeVisible();
      await expect(home.getByRole("heading", { name: "꾸준함은 완벽함보다 빛나요." })).toBeVisible();
      const homeScene = await home.evaluate(el => ({
        far: el.querySelector(".closing-wave-far")!.getAttribute("d"),
        near: el.querySelector(".closing-wave-near")!.getAttribute("d"),
        farColor: getComputedStyle(el.querySelector(".closing-wave-far-left")!).stopColor,
        glow: !!el.querySelector(".closing-horizon-light"),
      }));
      await page.locator("#home-review").click();
      await page.locator("#cal-review").click();
      const closing = page.locator("footer.closing-footer--reflection[aria-label='돌아보기 마무리']");
      await expect(closing).toHaveCount(1);
      await expect(closing).toContainText("다시 시작하는 하루도 충분히 빛나요.");
      await expect(closing.locator(".closing-brand, .closing-copy h2")).toHaveCount(0);
      const scene = await closing.evaluate(el => {
        const rect = el.getBoundingClientRect();
        const landscape = el.querySelector(".closing-landscape")!.getBoundingClientRect();
        return {
          far: el.querySelector(".closing-wave-far")!.getAttribute("d"),
          near: el.querySelector(".closing-wave-near")!.getAttribute("d"),
          farColor: getComputedStyle(el.querySelector(".closing-wave-far-left")!).stopColor,
          glow: !!el.querySelector(".closing-horizon-light"),
          sceneHeight: landscape.height, bottom: rect.bottom,
          viewport: innerHeight,
          overflows: document.documentElement.scrollWidth > innerWidth,
        };
      });
      expect(scene.far).toBe(homeScene.far);
      expect(scene.near).toBe(homeScene.near);
      expect(scene.farColor).toBe(homeScene.farColor);
      expect(scene.glow).toBe(homeScene.glow);
      expect(scene.sceneHeight).toBeGreaterThanOrEqual(120);
      expect(scene.sceneHeight).toBeLessThanOrEqual(125);
      expect(scene.bottom).toBeGreaterThanOrEqual(scene.viewport - 2);
      expect(scene.bottom).toBeLessThanOrEqual(scene.viewport + 2);
      expect(scene.overflows).toBe(false);
    });
  }
}

test("V4.5.1 today is included in the current week", async ({page})=>{
 await page.clock.setFixedTime(new Date("2026-11-20T12:00:00+09:00"));
 await openHome(page);
 await seedMissedHabit(page);
 await page.locator(".daily-check").first().click();
 await expect(page.getByRole("button",{name:"실행 취소"})).toBeVisible();
 await page.locator("#home-review").click();
 await page.locator("#cal-review").click();
 await expect(page.locator(".rv-graph")).toContainText("5회 중 1회");
 await expect(page.locator("button.rv-row")).toContainText("20%");
});

/** V2.1: only the existing editor writes settings, including while offline. */
test("reflection edits current schedule in place and preserves every past entry", async ({ page, context }) => {
  await page.clock.setFixedTime(new Date("2026-11-20T12:00:00+09:00"));
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
  await seedMissedHabit(page);
  const readPast = () => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("byeolharu-v2");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const request = db.transaction("scopes", "readonly").objectStore("scopes").get("guest");
      const state = await new Promise<{ entities: Record<string, { day: string }> }>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return Object.entries(state.entities).filter(([key, entity]) =>
        key.startsWith("habit_entries:") && entity.day < "2026-11-20" && key.endsWith(":v41-fixture-missed-habit"));
    } finally { db.close(); }
  });
  const original = await readPast();
  expect(original).toHaveLength(6);
  await page.locator("#home-review").click();
  await page.locator("#cal-review").click();
  await page.locator(".rv-graph button").nth(3).click();
  await page.locator("button.rv-row").click();
  const card=page.locator(".rv-item");
  const edit=card.getByLabel("습관 설정");
  await edit.focus();
  await edit.press("Enter");
  const dialog = page.getByRole("dialog", { name: "습관 수정하기" });
  await expect(dialog.getByLabel("습관 이름")).toHaveValue("V4.1 물 마시기");
  await dialog.getByRole("button", { name: "주말", exact: true }).click();
  await dialog.getByRole("button", { name: "취소", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(edit).toBeFocused();
  await expect(card).toContainText("매일 · 아침 루틴");
  await expect(page.locator(".rv-days [aria-pressed=true]")).toContainText("19");
  await edit.click();
  await dialog.getByRole("button", { name: "주말", exact: true }).click();
  await dialog.getByLabel("예정 시간").fill("22:30");
  await context.setOffline(true);
  await dialog.getByRole("button", { name: "수정 완료" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "습관 상세" })).toBeVisible();
  await expect(card).toContainText("주말 · 저녁 10:30");
  await expect(page.locator(".rv-days [aria-pressed=true]")).toContainText("19");
  await expect(page.locator(".rv-days")).toContainText("미완료");
  await expect(card.getByRole("button", { name: "오늘 기록하기" })).toHaveCount(0);
  await expect(edit).toBeFocused();
  expect(await readPast()).toEqual(original);
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByRole("button", { name: "새 습관 추가", exact: true })).toBeEnabled();
  await page.locator("#home-review").click();
  await page.locator("#cal-review").click();
  await page.locator("button.rv-row").click();
  await expect(card).toContainText("주말 · 저녁 10:30");
  await expect(page.locator(".rv-days")).toContainText("미완료");
  await edit.click();
  await expect(dialog.getByRole("button", { name: "주말", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByLabel("예정 시간")).toHaveValue("22:30");
  await dialog.getByRole("button", { name: "취소", exact: true }).click();
});

test("deleted daily habits retain historical details without a dead settings button", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-20T12:00:00+09:00"));
  await page.setViewportSize({ width: 320, height: 760 });
  await openHome(page);
  await seedMissedHabit(page);
  const openLastWeek = async () => {
    await page.locator("#home-review").click();
    await page.locator("#cal-review").click();
    await page.getByLabel("이전 주", { exact: true }).click();
    await page.locator("button.rv-row").filter({ hasText: "V4.1 물 마시기" }).click();
    await expect(page.getByRole("heading", { name: "V4.1 물 마시기" })).toBeVisible();
    await expect(page.getByLabel("11.15 기록 보기")).toContainText("미완료");
  };
  await openLastWeek();
  const settings = page.getByRole("button", { name: "습관 설정", exact: true });
  await settings.click();
  await page.getByRole("button", { name: "이 습관 삭제하기" }).click();
  await page.getByRole("button", { name: "삭제하기", exact: true }).click();
  await expect(page.getByText("습관이 삭제되었습니다.")).toBeVisible();
  await page.reload();
  await openLastWeek();
  await expect(settings).toHaveCount(0);
  await page.getByLabel("11.14 기록 보기").click();
  await expect(page.getByLabel("11.14 기록 보기")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("수정 기간이 지났어요")).toBeVisible();
});
