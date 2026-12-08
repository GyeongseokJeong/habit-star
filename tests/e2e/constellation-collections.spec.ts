import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { COLLECTION_PREFERENCE_KEY, CONSTELLATION_COLLECTIONS, DEFAULT_COLLECTION, collectionArt } from "../../lib/constellation/collections";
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

for (const width of [320, 390, 430]) for (const theme of ["light", "dark"]) {
  test(`collection selection is compatible with the released catalog at ${width}px in ${theme}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 840 });
    await page.clock.setFixedTime(new Date("2026-11-19T20:00:00+09:00"));
    await page.goto("/");
    await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
    await page.evaluate(key => localStorage.setItem(key, "unavailable-collection"), COLLECTION_PREFERENCE_KEY);
    await seedConstellationPoints(page, 50);
    if (theme === "dark") await page.getByRole("button", { name: "다크 모드로 전환" }).click();
    const opener = page.getByRole("button", { name: /나의 별자리 STAGE 4/ });
    await expect(opener.locator("img")).toHaveAttribute("src", collectionArt(DEFAULT_COLLECTION, 4).homeSrc);
    const before = await entities(page);
    await opener.click();
    const detail = page.getByRole("dialog", { name: "나의 별자리" });
    await expect(detail.locator(".constellation-growth-numbers strong")).toHaveText("50점");
    const options = detail.getByRole("group", { name: "별빛 컬렉션 선택" });
    if (CONSTELLATION_COLLECTIONS.length === 1) {
      await expect(options).toHaveCount(0);
      expect(await page.evaluate(key => localStorage.getItem(key), COLLECTION_PREFERENCE_KEY)).toBe("unavailable-collection");
      return;
    }
    await expect(options.getByRole("button")).toHaveCount(CONSTELLATION_COLLECTIONS.length);
    for (const collection of CONSTELLATION_COLLECTIONS.filter(c => c.id !== DEFAULT_COLLECTION.id)) {
      const choice = options.getByRole("button", { name: collection.label });
      await choice.focus(); await page.keyboard.press("Enter");
      await expect(choice).toHaveAttribute("aria-pressed", "true");
      await expect(detail.locator(".constellation-growth-numbers strong")).toHaveText("50점");
      const art = detail.locator(".constellation-scene img");
      await expect(art).toHaveAttribute("src", new RegExp(encodeURIComponent(collectionArt(collection, 4).src)));
      await expect(detail.getByRole("button", { name: /Stage 5 / })).toHaveCount(0);
      expect(await choice.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await detail.getByRole("button", { name: /원화 크게 보기/ }).click();
      const zoom = page.getByRole("dialog", { name: /원화 확대 감상/ });
      await expect(zoom.locator("img")).toHaveAttribute("src", new RegExp(encodeURIComponent(collectionArt(collection, 4).src)));
      await zoom.getByRole("button", { name: "확대 감상 닫기" }).click();
      await detail.getByRole("button", { name: "별빛 카드 만들기" }).click();
      const preview = page.getByRole("dialog", { name: "별빛 카드" });
      await expect(preview.locator("img")).toHaveAttribute("src", new RegExp(encodeURIComponent(collectionArt(collection, 4).src)));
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
      await expect(opener.locator("img")).toHaveAttribute("src", collectionArt(collection, 4).homeSrc);
      await page.reload();
      await expect(opener.locator("img")).toHaveAttribute("src", collectionArt(collection, 4).homeSrc);
      expect(await entities(page)).toEqual(before);
      await opener.click();
      await expect(options.getByRole("button", { name: collection.label })).toHaveAttribute("aria-pressed", "true");
    }
  });
}

test("approved whale home stages 4 and 5 load the distinct, user-confirmed assets", async ({ page }) => {
  const whale = CONSTELLATION_COLLECTIONS.find(collection => collection.id === "whale")!;
  expect(whale).toBeDefined();
  await page.clock.setFixedTime(new Date("2026-11-19T20:00:00+09:00"));
  await page.goto("/");
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await page.evaluate(key => localStorage.setItem(key, "whale"), COLLECTION_PREFERENCE_KEY);
  for (const [points, stage] of [[50, 4], [100, 5]] as const) {
    await seedConstellationPoints(page, points);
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
  await page.goto("/");
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await page.evaluate(key => localStorage.setItem(key, "worldtree"), COLLECTION_PREFERENCE_KEY);
  for (const [points, stage] of [[0, 1], [7, 2], [20, 3], [50, 4], [100, 5], [200, 6]] as const) {
    await seedConstellationPoints(page, points);
    const hero = page.getByRole("button", { name: new RegExp("나의 별자리 STAGE " + stage) });
    const artwork = collectionArt(tree, stage);
    const home = hero.locator("img");
    await expect(home).toHaveAttribute("src", artwork.homeSrc);
    await expect.poll(() => home.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])).toEqual([1950, 850]);
    await hero.click();
    const detail = page.getByRole("dialog", { name: "나의 별자리" });
    await expect(detail.locator(".constellation-growth-numbers strong")).toHaveText(points + "점");
    await expect(detail.getByRole("button", { name: "세계수" })).toHaveAttribute("aria-pressed", "true");
    const portrait = detail.locator(".constellation-scene img");
    await expect(portrait).toHaveAttribute("src", new RegExp(encodeURIComponent(artwork.src)));
    await expect.poll(() => portrait.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    await page.keyboard.press("Escape");
    await expect(detail).toHaveCount(0);
  }
});
