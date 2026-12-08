import { openHome } from "./fixtures/open-home";
import { expect, test } from "@playwright/test";
import { seedConstellationPoints } from "./fixtures/constellation-points";

test.use({ timezoneId: "Asia/Seoul" });
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-19T20:00:00+09:00"));
});

for (const width of [320, 375, 390, 430]) {
  for (const theme of ["light", "dark"] as const) {
    test(`V5 STEP 1 preview is read-only, 4:5 and navigable at ${width}px in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 820 });
      await openHome(page);
      const opener = page.getByRole("button", { name: /나의 별자리 STAGE 1/ });
      await expect(opener).toBeVisible();
      if (theme === "dark") {
        await page.getByRole("button", { name: "다크 모드로 전환" }).click();
      }
      await opener.click();
      const dialog = page.getByRole("dialog", { name: "나의 별자리" });
      await expect(dialog).toBeVisible();
      const entry = dialog.getByRole("button", { name: "별빛 카드 만들기" });
      await expect(entry).toBeVisible();
      const entryRect = await entry.boundingBox();
      expect(entryRect?.height).toBeGreaterThanOrEqual(44);

      await entry.click();
      const preview = page.getByRole("dialog", { name: "별빛 카드" });
      await expect(preview).toBeVisible();
      await expect(dialog).toHaveCount(0);
      const card = preview.locator(".starlight-share-card");
      await expect(card).toBeVisible();
      const bounds = await card.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.height / bounds!.width).toBeCloseTo(1.25, 1);
      const art = card.locator("[data-constellation-stage='1']");
      await expect(art).toBeVisible();
      const artBounds = await art.boundingBox();
      expect(artBounds).not.toBeNull();
      // Artwork must retain the approved 2:3 geometry. The blurred copy
      // increases visual presence without stretching or cropping the original.
      expect(artBounds!.height / artBounds!.width).toBeCloseTo(1.5, 1);
      expect(artBounds!.width / bounds!.width).toBeGreaterThan(0.36);
      const skyBounds = await card.locator(".starlight-share-sky").boundingBox();
      expect(skyBounds).not.toBeNull();
      // Allow 2px subpixel rounding between the flex sky and portrait box;
      // meaningful artwork cropping still fails this assertion.
      expect(artBounds!.y).toBeGreaterThanOrEqual(skyBounds!.y - 2);
      expect(artBounds!.y + artBounds!.height).toBeLessThanOrEqual(skyBounds!.y + skyBounds!.height + 2);
      await expect(art.locator("img")).toHaveCSS("object-fit", "contain");
      await expect(card).toHaveCSS("aspect-ratio", "4 / 5");
      await expect(card).toContainText("현재 기록");
      await expect(card).toContainText("Stage 1");
      await expect(card.getByText("Stage 1", { exact: true })).toHaveCount(1);
      await expect(card.getByText("별하루", { exact: true })).toHaveCount(1);
      await expect(card.getByText("BYEOLHARU", { exact: true })).toHaveCount(1);
      await expect(card).not.toContainText("MY STARLIGHT");
      await expect(preview.locator(".starlight-preview-footnote")).toHaveCount(0);
      await expect(card).toContainText("누적 실천");
      await expect(card).toContainText("연속 실천");
      await expect(preview.getByRole("button", { name: "이미지 저장" })).toBeVisible();
      await expect(preview.getByRole("button", { name: /공유/ })).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog", { name: "나의 별자리" })).toBeVisible();
      await expect(entry).toBeFocused();
      await expect(preview).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(opener).toBeFocused();
    });
  }
}

test("V5 returning from preview reveals the restored focus on a short viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await openHome(page);
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await page.getByRole("button", { name: /나의 별자리 STAGE 1/ }).click();
  const dialog = page.getByRole("dialog", { name: "나의 별자리" });
  const entry = dialog.getByRole("button", { name: "별빛 카드 만들기" });
  await entry.scrollIntoViewIfNeeded();
  await entry.click();
  const preview = page.getByRole("dialog", { name: "별빛 카드" });
  await expect(preview).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(entry).toBeFocused();
  await expect(entry).toBeInViewport();
});

test("V5.4 preview uses each selected unlocked stage and preserves live metrics and gallery selection", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await seedConstellationPoints(page, 20);
  const opener = page.getByRole("button", { name: /나의 별자리 STAGE 3/ });
  await opener.click();
  const detail = page.getByRole("dialog", { name: "나의 별자리" });
  for (const [stage, title] of [[1, "첫 번째 별빛"], [2, "별이 모이는 밤"], [3, "별빛의 연결"]] as const) {
    await detail.getByRole("button", { name: new RegExp(`Stage ${stage} ${title}`) }).click();
    await expect(detail.getByRole("heading", { name: title })).toBeVisible();
    await detail.getByRole("button", { name: "별빛 카드 만들기" }).click();
    const preview = page.getByRole("dialog", { name: "별빛 카드" });
    const card = preview.locator(".starlight-share-card");
    await expect(card.locator(`[data-constellation-stage='${stage}']`)).toBeVisible();
    await expect(card.getByText(`Stage ${stage}`, { exact: true })).toHaveCount(1);
    await expect(card.getByRole("heading", { name: title })).toBeVisible();
    await expect(card).toContainText("현재 기록");
    await expect(card).toContainText("20회");
    await expect(card.locator("[data-constellation-stage]")).toHaveCount(1);
    await preview.getByRole("button", { name: "별자리 성장으로 돌아가기" }).click();
    await expect(detail.getByRole("heading", { name: title })).toBeVisible();
    await expect(detail.getByRole("button", { name: "별빛 카드 만들기" })).toBeFocused();
  }
  await expect(detail.getByRole("button", { name: "다음 별자리" })).toBeDisabled();
  await detail.getByRole("button", { name: "닫기" }).click();
  await expect(opener).toBeFocused();
});

test("V5 approved artwork stays intact at Stage 6 with a single current Stage label", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await seedConstellationPoints(page, 200);
  await page.getByRole("button", { name: /나의 별자리 STAGE 6/ }).click();
  await page.getByRole("dialog", { name: "나의 별자리" })
    .getByRole("button", { name: "별빛 카드 만들기" }).click();
  const card = page.getByRole("dialog", { name: "별빛 카드" }).locator(".starlight-share-card");
  const art = card.locator("[data-constellation-stage='6']");
  await expect(art).toBeVisible();
  const image = art.locator("img");
  await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect(await image.evaluate((element) => {
    const img = element as HTMLImageElement;
    return img.naturalHeight / img.naturalWidth;
  })).toBeCloseTo(1.5, 1);
  await expect(image).toHaveCSS("object-fit", "contain");
  await expect(card.getByText("Stage 6", { exact: true })).toHaveCount(1);
  await expect(card.getByText("빛나는 은하", { exact: true })).toHaveCount(1);
  await expect(card.getByText("BYEOLHARU", { exact: true })).toHaveCount(1);
  const dimensions = await card.boundingBox();
  expect(dimensions!.height / dimensions!.width).toBeCloseTo(1.25, 1);
});

for (const size of [{ width: 320, height: 640 }, { width: 390, height: 844 }]) {
  test(`V5 minimal preview starts at the card top after switching from a scrolled growth detail at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await openHome(page);
    await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
    await page.getByRole("button", { name: /나의 별자리 STAGE 1/ }).click();
    const growth = page.getByRole("dialog", { name: "나의 별자리" });
    const entry = growth.getByRole("button", { name: "별빛 카드 만들기" });
    await entry.scrollIntoViewIfNeeded();
    await entry.click();
    const preview = page.getByRole("dialog", { name: "별빛 카드" });
    const card = preview.locator(".starlight-share-card");
    const header = preview.locator(".modal-top");
    await expect(card).toBeVisible();
    const cardRect = await card.boundingBox();
    const headerRect = await header.boundingBox();
    expect(cardRect).not.toBeNull();
    expect(headerRect).not.toBeNull();
    // Unlike the expanded Instagram help, the compact view should open with
    // its card beginning below the sticky title rather than already clipped.
    expect(cardRect!.y).toBeGreaterThanOrEqual(headerRect!.y + headerRect!.height - 12);
    expect(cardRect!.y).toBeLessThan(size.height);
    await expect(preview.locator(".starlight-instagram-help")).toHaveCount(0);
    await expect(preview.locator(".starlight-actions button")).toHaveCount(1);
    await expect(preview.locator(".starlight-share-card")).toHaveCSS("aspect-ratio", "4 / 5");
  });
}
