import { openHome } from "./fixtures/open-home";
import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { COLLECTION_PREFERENCE_KEY, CONSTELLATION_COLLECTIONS, BASE_COLLECTIONS, DEFAULT_COLLECTION, collectionArt } from "../../lib/constellation/collections";
import { seedConstellationPoints } from "./fixtures/constellation-points";

test.use({ timezoneId: "Asia/Seoul", acceptDownloads: true });

async function entities(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("byeolharu-v2"); req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
    });
    try {
      return await new Promise(resolve => {
        const req = db.transaction("scopes").objectStore("scopes").get("guest");
        req.onsuccess = () => resolve(req.result.entities);
      });
    } finally { db.close(); }
  });
}

function practiceEntities(value: unknown) {
  return Object.fromEntries(Object.entries(value as Record<string, { kind: string }>).filter(([, row]) => row.kind !== "days"));
}

async function selectCollection(page: Page, label: string) {
  await page.locator("button.starlit-card").click();
  await page.getByRole("button", { name: /컬렉션 보기/ }).click();
  await page.getByRole("button", { name: label, exact: true }).click();
  await page.getByRole("dialog", { name: /로 변경할까요\?$/ }).getByRole("button", { name: "변경하기" }).click();
  await expect(page.getByRole("button", { name: label + ", 컬렉션 보기" })).toBeVisible();
  await page.keyboard.press("Escape");
}

for (const width of [320, 390, 430]) for (const theme of ["light", "dark"]) {
  test(`collection selection is compatible with the released catalog at ${width}px in ${theme}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 840 });
    await page.clock.setFixedTime(new Date("2026-11-19T20:00:00+09:00"));
    await openHome(page);
    await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
    await page.evaluate(key => localStorage.setItem(key, "unavailable-collection"), COLLECTION_PREFERENCE_KEY);
    await seedConstellationPoints(page, 50);
    if (theme === "dark") await page.getByRole("button", { name: "다크 모드로 전환" }).click();
    const opener = page.locator("button.starlit-card");
    await expect(opener.locator("img")).toHaveAttribute("src", collectionArt(DEFAULT_COLLECTION, 4).homeSrc);
    const before = await entities(page);
    await opener.click();
    const detail = page.getByRole("dialog", { name: "나의 별자리" });
    await expect(detail.locator(".constellation-growth-numbers strong")).toHaveText("50점");
    const entry = detail.getByRole("button", { name: /컬렉션 보기/ });
    if (BASE_COLLECTIONS.length === 1) {
      await expect(entry).toHaveCount(0);
      expect(await page.evaluate(key => localStorage.getItem(key), COLLECTION_PREFERENCE_KEY)).toBe("unavailable-collection");
      return;
    }
    const gallery = page.getByRole("dialog", { name: "별빛 컬렉션" });
    const options = gallery.getByRole("group", { name: "별빛 컬렉션 선택" });
    await expect(detail.getByRole("group", { name: "별빛 컬렉션 선택" })).toHaveCount(0);
    for (const collection of BASE_COLLECTIONS.filter(c => c.id !== DEFAULT_COLLECTION.id)) {
      await entry.click();
      await expect(gallery).toBeVisible();
      await expect(options.getByRole("button")).toHaveCount(BASE_COLLECTIONS.length);
      await expect(gallery.getByText("앞으로 만날 컬렉션")).toHaveCount(0);
      for (const item of BASE_COLLECTIONS) {
        const thumbnail = options.getByRole("button", { name: item.label, exact: true }).locator("img");
        await expect(thumbnail).toHaveAttribute("src", collectionArt(item, item.id === DEFAULT_COLLECTION.id ? 4 : 1).homeSrc);
        await expect(thumbnail).toHaveCSS("object-fit", "contain");
        await expect.poll(() => thumbnail.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1950);
      }
      const choice = options.getByRole("button", { name: collection.label, exact: true });
      expect(await choice.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      const geometry = await gallery.evaluate(el => ({ client: el.clientWidth, scroll: el.scrollWidth }));
      expect(geometry.scroll).toBeLessThanOrEqual(geometry.client);
      const savedBefore = await page.evaluate(key => localStorage.getItem(key), COLLECTION_PREFERENCE_KEY);
      await choice.focus(); await page.keyboard.press("Enter");
      const confirm = page.getByRole("dialog", { name: /로 변경할까요\?$/ });
      await expect(confirm).toBeVisible();
      await expect(confirm.locator("img")).toHaveAttribute("src", collectionArt(collection, 1).homeSrc);
      await expect(confirm.locator("img")).toHaveCSS("object-fit", "contain");
      await expect(confirm).toContainText("성장 기록은");
      expect(await page.evaluate(key => localStorage.getItem(key), COLLECTION_PREFERENCE_KEY)).toBe(savedBefore);
      expect(practiceEntities(await entities(page))).toEqual(practiceEntities(before));
      for (const button of await confirm.getByRole("button").all()) {
        const box = await button.boundingBox();
        expect(box!.width).toBeGreaterThanOrEqual(44);
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }
      expect(await confirm.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(await confirm.evaluate(el => el.clientWidth));
      await confirm.getByRole("button", { name: "취소", exact: true }).click();
      await expect(confirm).toHaveCount(0);
      await expect(gallery).toBeVisible();
      await expect(choice).toBeFocused();
      expect(await page.evaluate(key => localStorage.getItem(key), COLLECTION_PREFERENCE_KEY)).toBe(savedBefore);
      await choice.click();
      await confirm.getByRole("button", { name: "변경하기", exact: true }).click();
      await expect(confirm).toHaveCount(0);
      await expect(gallery).toHaveCount(0);
      await expect(entry).toContainText(collection.label);
      await expect(entry).toBeFocused();
      await expect(detail.locator(".constellation-growth-numbers strong")).toHaveText("0점");
      const art = detail.locator(".constellation-scene img");
      await expect(art).toHaveAttribute("src", new RegExp(encodeURIComponent(collectionArt(collection, 1).src)));
      await expect(detail.getByRole("button", { name: /Stage 5 / })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await detail.getByRole("button", { name: /원화 크게 보기/ }).click();
      const zoom = page.getByRole("dialog", { name: /원화 확대 감상/ });
      await expect(zoom.locator("img")).toHaveAttribute("src", new RegExp(encodeURIComponent(collectionArt(collection, 1).src)));
      await zoom.getByRole("button", { name: "확대 감상 닫기" }).click();
      await detail.getByRole("button", { name: "별빛 카드 만들기" }).click();
      const preview = page.getByRole("dialog", { name: "별빛 카드" });
      await expect(preview.locator("img")).toHaveAttribute("src", new RegExp(encodeURIComponent(collectionArt(collection, 1).src)));
      if (width === 390 && theme === "dark") {
        const result = page.waitForEvent("download", { timeout: 90_000 });
        await preview.getByRole("button", { name: "이미지 저장" }).click();
        const bytes = await readFile((await (await result).path())!);
        expect(bytes.readUInt32BE(16)).toBe(1080);
        expect(bytes.readUInt32BE(20)).toBe(1350);
        await expect(preview.getByRole("status")).toContainText("저장을 요청했어요");
      }
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(opener.locator("img")).toHaveAttribute("src", collectionArt(collection, 1).homeSrc);
      await page.reload();
      await expect(opener.locator("img")).toHaveAttribute("src", collectionArt(collection, 1).homeSrc);
      expect(practiceEntities(await entities(page))).toEqual(practiceEntities(before));
      await opener.click();
      await entry.click();
      await expect(options.getByRole("button", { name: collection.label, exact: true })).toHaveAttribute("aria-pressed", "true");
      await gallery.getByRole("button", { name: "별자리 성장으로 돌아가기" }).click();
      await expect(entry).toBeFocused();
    }
  });
}

test("approved whale home stages 4 and 5 load the distinct, user-confirmed assets", async ({ page }) => {
  const whale = CONSTELLATION_COLLECTIONS.find(collection => collection.id === "whale")!;
  expect(whale).toBeDefined();
  await page.clock.setFixedTime(new Date("2026-11-19T20:00:00+09:00"));
  await openHome(page);
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await selectCollection(page, "은하 고래");
  for (const [points, stage] of [[50, 4], [100, 5]] as const) {
    await seedConstellationPoints(page, points, "whale");
    const hero = page.getByRole("button", { name: new RegExp("나의 별자리 STAGE " + stage) });
    const art = hero.locator("img");
    await expect(art).toHaveAttribute("src", collectionArt(whale, stage).homeSrc);
    await expect.poll(() => art.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1950);
  }
  expect(collectionArt(whale, 4).homeSrc).not.toBe(collectionArt(whale, 5).homeSrc);
});

test("approved worldtree V2 stages 1 through 6 display their matching home and portrait assets", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const tree = CONSTELLATION_COLLECTIONS.find(collection => collection.id === "worldtree")!;
  expect(tree).toBeDefined();
  await page.clock.setFixedTime(new Date("2026-11-19T20:00:00+09:00"));
  await openHome(page);
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await selectCollection(page, "세계수");
  for (const [points, stage] of [[0, 1], [7, 2], [20, 3], [50, 4], [100, 5], [200, 6]] as const) {
    await seedConstellationPoints(page, points, "worldtree");
    const hero = page.getByRole("button", { name: new RegExp("나의 별자리 STAGE " + stage) });
    const artwork = collectionArt(tree, stage);
    const home = hero.locator("img");
    await expect(home).toHaveAttribute("src", artwork.homeSrc);
    await expect.poll(() => home.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])).toEqual([1950, 850]);
    await hero.click();
    const detail = page.getByRole("dialog", { name: "나의 별자리" });
    await expect(detail.locator(".constellation-growth-numbers strong")).toHaveText(points + "점");
    await expect(detail.getByRole("button", { name: "세계수, 컬렉션 보기" })).toBeVisible();
    const portrait = detail.locator(".constellation-scene img");
    await expect(portrait).toHaveAttribute("src", new RegExp(encodeURIComponent(artwork.src)));
    await expect.poll(() => portrait.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await page.keyboard.press("Escape");
    await expect(detail).toHaveCount(0);
  }
});

test("gallery back preserves past-stage browsing, changing the collection returns to live stage", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await page.clock.setFixedTime(new Date("2026-11-19T20:00:00+09:00"));
  await openHome(page);
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await seedConstellationPoints(page, 50);
  const opener = page.locator("button.starlit-card");
  await opener.click();
  const detail = page.getByRole("dialog", { name: "나의 별자리" });
  await detail.getByRole("button", { name: "이전 별자리" }).click();
  await expect(detail.getByText("지난 별자리", { exact: true })).toBeVisible();
  const entry = detail.getByRole("button", { name: /컬렉션 보기/ });
  const gallery = page.getByRole("dialog", { name: "별빛 컬렉션" });
  await entry.click();
  await expect(gallery.getByRole("button", { name: "별빛 사슴", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(detail.getByRole("heading", { name: "별빛의 연결" })).toBeVisible();
  await expect(entry).toBeFocused();
  await entry.click();
  const whale = gallery.getByRole("button", { name: "은하 고래", exact: true });
  const current = gallery.getByRole("button", { name: "별빛 사슴", exact: true });
  await current.click();
  const confirm = page.getByRole("dialog", { name: /로 변경할까요\?$/ });
  await expect(confirm).toHaveCount(0);
  await expect(gallery).toBeVisible();
  await whale.click();
  await expect(confirm.locator("img")).toHaveAttribute("src", collectionArt(BASE_COLLECTIONS.find(item => item.id === "whale")!, 1).homeSrc);
  await page.keyboard.press("Escape");
  await expect(confirm).toHaveCount(0);
  await expect(gallery).toBeVisible();
  await expect(whale).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(detail.getByRole("heading", { name: "별빛의 연결" })).toBeVisible();
  await entry.click();
  await whale.click();
  await confirm.getByRole("button", { name: "변경하기", exact: true }).click();
  await expect(detail.getByRole("heading", { name: "첫 번째 별빛" })).toBeVisible();
  await expect(detail.getByText("지난 별자리", { exact: true })).toHaveCount(0);
  await expect(detail.locator(".constellation-growth-numbers strong")).toHaveText("0점");
  await entry.click();
  await gallery.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(gallery).toHaveCount(0);
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(detail.getByRole("button", { name: "은하 고래, 컬렉션 보기" })).toBeVisible();
});

test("a failed durable collection save leaves the existing selection and records unchanged", async ({ page }) => {
  await openHome(page);
  const before = await entities(page);
  await page.locator("button.starlit-card").click();
  await page.getByRole("button", { name: /컬렉션 보기/ }).click();
  await page.getByRole("button", { name: "세계수", exact: true }).click();
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function(...args) {
      if (this.name === "scopes") throw new Error("test storage failure");
      return original.apply(this, args);
    };
  });
  const confirm = page.getByRole("dialog", { name: "세계수로 변경할까요?" });
  await confirm.getByRole("button", { name: "변경하기", exact: true }).click();
  await expect(confirm.getByRole("alert")).toContainText("저장하지 못했어요");
  await confirm.getByRole("button", { name: "취소", exact: true }).click();
  await expect(page.getByRole("button", { name: "별빛 사슴", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await entities(page)).toEqual(before);
});

test("collection confirmation shows only the current stage of every target and never previews a locked stage", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.clock.setFixedTime(new Date("2026-11-19T20:00:00+09:00"));
  await openHome(page);
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await page.evaluate(({ key, id }) => localStorage.setItem(key, id), { key: COLLECTION_PREFERENCE_KEY, id: DEFAULT_COLLECTION.id });
  for (const [points, stage] of [[0, 1], [7, 2], [20, 3], [50, 4], [100, 5], [200, 6]] as const) {
    await seedConstellationPoints(page, points);
    const hero = page.getByRole("button", { name: new RegExp("나의 별자리 STAGE " + stage) });
    await hero.click();
    const detail = page.getByRole("dialog", { name: "나의 별자리" });
    await detail.getByRole("button", { name: /컬렉션 보기/ }).click();
    const gallery = page.getByRole("dialog", { name: "별빛 컬렉션" });
    for (const collection of BASE_COLLECTIONS.filter(item => item.id !== DEFAULT_COLLECTION.id)) {
      const choice = gallery.getByRole("button", { name: collection.label, exact: true });
      await choice.click();
      const confirm = page.getByRole("dialog", { name: /로 변경할까요\?$/ });
      const image = confirm.locator("img");
      await expect(image).toHaveCount(1);
      await expect(image).toHaveAttribute("src", collectionArt(collection, 1).homeSrc);
      await expect.poll(() => image.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1950, 850]);
      await expect(confirm.getByRole("button", { name: "변경하기" })).toBeInViewport();
      if (stage === 1) {
        // Dismiss on backdrop and on the same cancel control Android Back uses.
        await page.mouse.click(1, 1);
        await expect(confirm).toHaveCount(0);
        await choice.click();
        await confirm.locator("[data-confirm-cancel]").click();
      } else {
        await page.keyboard.press("Escape");
      }
      await expect(confirm).toHaveCount(0);
      await expect(gallery).toBeVisible();
      await expect(choice).toBeFocused();
      expect(await page.evaluate(key => localStorage.getItem(key), COLLECTION_PREFERENCE_KEY)).toBe(DEFAULT_COLLECTION.id);
    }
    await page.keyboard.press("Escape");
    await expect(detail.locator(".constellation-growth-numbers strong")).toHaveText(points + "점");
    await page.keyboard.press("Escape");
  }
});

for (const width of [320, 390, 430]) for (const theme of ["light", "dark"] as const) {
  test(`new user previews Stage 4 but starts at Stage 1 at ${width}px in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 680 });
    await page.emulateMedia({ colorScheme: theme });
    await page.addInitScript(mode => localStorage.setItem("byeolharu_v3_theme_mode", mode), theme);
    await page.goto("/");
    const first = page.getByRole("dialog", { name: "나만의 별자리를 선택해요" });
    await expect(first).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-byeolharu-theme", theme);
    await expect(first).toHaveAccessibleDescription(/작은 별빛에서 그림처럼 자라요.*모두 무료이고 나중에 바꿀 수 있어요/);
    await expect(first.getByText(/STAGE\s*[1-6]|\d+점/)).toHaveCount(0);
    await expect(first.getByRole("button", { name: "선택한 별자리로 시작하기" })).toBeDisabled();
    for (const item of BASE_COLLECTIONS) {
      const button = first.getByRole("button", { name: item.label, exact: true });
      await expect(button).toHaveAttribute("aria-pressed", "false");
      await expect(button.locator("img")).toHaveAttribute("src", collectionArt(item, 4).homeSrc);
      await expect(button.locator("img")).toHaveCSS("object-fit", "contain");
      await expect.poll(() => button.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1950);
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await first.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect.poll(async () => {
      const box = await first.boundingBox();
      return Math.round(Math.abs(box!.y + box!.height / 2 - 340));
    }).toBeLessThanOrEqual(2);
    await page.keyboard.press("Escape");
    await expect(first).toBeVisible();
    const id = width === 320 ? "deer" : width === 390 ? "whale" : "worldtree";
    const chosen = BASE_COLLECTIONS.find(c => c.id === id)!;
    const option = first.getByRole("button", { name: chosen.label, exact: true });
    await option.focus();
    await page.keyboard.press("Enter");
    await expect(option).toHaveAttribute("aria-pressed", "true");
    await first.getByRole("button", { name: /로 시작하기$/ }).click();
    await expect(first).toHaveCount(0);
    const hero = page.locator("button.starlit-card");
    await expect(hero.locator("img")).toHaveAttribute("src", collectionArt(chosen, 1).homeSrc);
    await expect(hero.locator(".starlit-kicker")).toHaveText("STAGE 1");
    await hero.click();
    const detail = page.getByRole("dialog", { name: "나의 별자리" });
    await expect(detail.locator(".constellation-growth-numbers strong")).toHaveText("0점");
    await page.keyboard.press("Escape");
    await page.reload();
    await expect(hero.locator("img")).toHaveAttribute("src", collectionArt(chosen, 1).homeSrc);
    await expect(first).toHaveCount(0);
  });
}

test("first actual practice freezes today's attribution while switching artwork immediately", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-08T20:00:00+09:00"));
  await openHome(page);
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  await page.getByPlaceholder("예: 하루 10분 책 읽기").fill("독립 성장 확인");
  await page.getByRole("button", { name: "새 습관 추가하기" }).click();
  await page.getByRole("button", { name: "독립 성장 확인 실천하기", exact: true }).click();
  const hero = page.locator("button.starlit-card");
  await hero.click();
  const detail = page.getByRole("dialog", { name: "나의 별자리" });
  await expect(detail.locator(".constellation-growth-numbers strong")).not.toHaveText("0점");
  await detail.getByRole("button", { name: /컬렉션 보기/ }).click();
  const gallery = page.getByRole("dialog", { name: "별빛 컬렉션" });
  await gallery.getByRole("button", { name: "은하 고래", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "은하 고래로 변경할까요?" });
  await expect(confirm).toContainText("오늘의 별빛은 별빛 사슴에 쌓여요.");
  await confirm.getByRole("button", { name: "변경하기" }).click();
  await expect(detail.locator(".constellation-growth-numbers strong")).toHaveText("0점");
  await expect(detail.locator(".constellation-day-owner")).toContainText("별빛 사슴");
  await page.keyboard.press("Escape");
  const delay = page.locator(".growth-delay");
  await expect(delay).toContainText("은하 고래 · 내일 오전 5시부터 적립");
  await page.clock.setFixedTime(new Date("2026-12-09T04:59:59+09:00"));
  await page.reload();
  await expect(delay).toContainText("오늘 오전 5시부터 적립");
  await page.clock.setFixedTime(new Date("2026-12-09T05:00:00+09:00"));
  await page.reload();
  await expect(hero).toBeVisible();
  await expect(delay).toHaveCount(0);
  await hero.click();
  await expect(detail.locator(".constellation-day-owner")).toHaveCount(0);
  await expect(detail.locator(".constellation-growth-numbers strong")).toHaveText("0점");
});

test("earned but unreleased collections stay hidden while shared next-choice progress remains", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 840 });
  await page.clock.setFixedTime(new Date("2026-12-08T20:00:00+09:00"));
  await openHome(page);
  await seedConstellationPoints(page, 640);
  await page.locator("button.starlit-card").click();
  await page.getByRole("button", { name: /컬렉션 보기/ }).click();
  const gallery = page.getByRole("dialog", { name: "별빛 컬렉션" });
  await expect(gallery.locator(".constellation-total-line strong")).toHaveText("640점");
  await expect(gallery.getByText("160점", { exact: true })).toBeVisible();
  await expect(gallery.getByRole("progressbar", { name: "다음 컬렉션 획득까지의 별빛" })).toHaveAttribute("aria-valuemax", "800");
  await expect(gallery.getByRole("button", { name: /새 컬렉션 획득하기/ })).toHaveCount(0);
  await expect(gallery.getByText("앞으로 만날 컬렉션")).toHaveCount(0);
  await expect(gallery.getByRole("group", { name: "별빛 컬렉션 선택" }).getByRole("button")).toHaveCount(BASE_COLLECTIONS.length);
});

for (const collection of BASE_COLLECTIONS.filter(c => c.id !== DEFAULT_COLLECTION.id)) {
  test(`HOME V5 keeps all six ${collection.id} stages legible on a narrow screen`, async ({page}) => {
    await page.clock.setFixedTime(new Date("2026-11-19T20:00:00+09:00"));
    await page.setViewportSize({ width: 320, height: 740 });
    await openHome(page, collection.label);
    for (const art of collection.stages) {
      if (art.min) await seedConstellationPoints(page, art.min, collection.id);
      await page.addStyleTag({ content: "html{font-size:130%!important}" });
      const hero = page.locator(".starlit-hero");
      await expect(hero.locator("img")).toHaveAttribute("src", art.homeSrc);
      await expect(hero.locator(".starlit-title")).toContainText(art.title);
      await expect(hero.locator(".metrics")).toHaveCSS("width", "144px");
      expect(await hero.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
    }
  });
}
