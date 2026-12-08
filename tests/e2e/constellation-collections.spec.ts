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
        await expect(thumbnail).toHaveAttribute("src", collectionArt(item, 4).homeSrc);
        await expect(thumbnail).toHaveCSS("object-fit", "contain");
        await expect.poll(() => thumbnail.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1950);
      }
      const choice = options.getByRole("button", { name: collection.label, exact: true });
      expect(await choice.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      const geometry = await gallery.evaluate(el => ({ client: el.clientWidth, scroll: el.scrollWidth }));
      expect(geometry.scroll).toBeLessThanOrEqual(geometry.client);
      const savedBefore = await page.evaluate(key => localStorage.getItem(key), COLLECTION_PREFERENCE_KEY);
      await choice.focus(); await page.keyboard.press("Enter");
      const confirm = page.getByRole("dialog", { name: "컬렉션을 변경할까요?" });
      await expect(confirm).toBeVisible();
      await expect(confirm.locator("img")).toHaveAttribute("src", collectionArt(collection, 4).homeSrc);
      await expect(confirm.locator("img")).toHaveCSS("object-fit", "contain");
      await expect(confirm).toContainText("지금까지 모은 별빛과 성장 단계는 그대로 유지돼요.");
      expect(await page.evaluate(key => localStorage.getItem(key), COLLECTION_PREFERENCE_KEY)).toBe(savedBefore);
      expect(await entities(page)).toEqual(before);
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
      await expect(detail.locator(".constellation-growth-numbers strong")).toHaveText("50점");
      const art = detail.locator(".constellation-scene img");
      await expect(art).toHaveAttribute("src", new RegExp(encodeURIComponent(collectionArt(collection, 4).src)));
      await expect(detail.getByRole("button", { name: /Stage 5 / })).toHaveCount(0);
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
  await page.goto("/");
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await seedConstellationPoints(page, 50);
  const opener = page.getByRole("button", { name: /나의 별자리 STAGE 4/ });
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
  const confirm = page.getByRole("dialog", { name: "컬렉션을 변경할까요?" });
  await expect(confirm).toHaveCount(0);
  await expect(gallery).toBeVisible();
  await whale.click();
  await expect(confirm.locator("img")).toHaveAttribute("src", collectionArt(BASE_COLLECTIONS.find(item => item.id === "whale")!, 4).homeSrc);
  await page.keyboard.press("Escape");
  await expect(confirm).toHaveCount(0);
  await expect(gallery).toBeVisible();
  await expect(whale).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(detail.getByRole("heading", { name: "별빛의 연결" })).toBeVisible();
  await entry.click();
  await whale.click();
  await confirm.getByRole("button", { name: "변경하기", exact: true }).click();
  await expect(detail.getByRole("heading", { name: "나의 작은 별자리" })).toBeVisible();
  await expect(detail.getByText("지난 별자리", { exact: true })).toHaveCount(0);
  await expect(detail.locator(".constellation-growth-numbers strong")).toHaveText("50점");
  await entry.click();
  await gallery.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(gallery).toHaveCount(0);
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(detail.getByRole("button", { name: "은하 고래, 컬렉션 보기" })).toBeVisible();
});

test("a failed optional preference save preserves the session choice and warns without touching records", async ({ page }) => {
  await page.goto("/");
  const opener = page.getByRole("button", { name: /나의 별자리 STAGE 1/ });
  await expect(opener).toBeVisible();
  const before = await entities(page);
  await page.evaluate(key => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function(k, v) {
      if (k === key) throw new Error("test preference storage unavailable");
      return original.call(this, k, v);
    };
  }, COLLECTION_PREFERENCE_KEY);
  await opener.click();
  const detail = page.getByRole("dialog", { name: "나의 별자리" });
  await detail.getByRole("button", { name: /컬렉션 보기/ }).click();
  await page.getByRole("dialog", { name: "별빛 컬렉션" }).getByRole("button", { name: "세계수", exact: true }).click();
  await page.getByRole("dialog", { name: "컬렉션을 변경할까요?" }).getByRole("button", { name: "변경하기", exact: true }).click();
  await expect(detail.getByRole("button", { name: "세계수, 컬렉션 보기" })).toBeVisible();
  await expect(detail.getByRole("status")).toContainText("이번 실행에만 적용돼요");
  await expect(detail.locator(".constellation-growth-numbers strong")).toHaveText("0점");
  expect(await entities(page)).toEqual(before);
});


test("collection confirmation shows only the current stage of every target and never previews a locked stage", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.clock.setFixedTime(new Date("2026-11-19T20:00:00+09:00"));
  await page.goto("/");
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
      const confirm = page.getByRole("dialog", { name: "컬렉션을 변경할까요?" });
      const image = confirm.locator("img");
      await expect(image).toHaveCount(1);
      await expect(image).toHaveAttribute("src", collectionArt(collection, stage).homeSrc);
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
