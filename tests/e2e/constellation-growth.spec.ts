import { completeFromDetail } from "./fixtures/detail";
import { previousInstall } from "./fixtures/previous-install";
import { openHome } from "./fixtures/open-home";
import { expect, test } from "@playwright/test";
import { seedConstellationPoints } from "./fixtures/constellation-points";

// Artwork/growth regression tests must not depend on the runner's local hour.
// The fixed night session keeps the existing night-habit interactions visible,
// including after seedConstellationPoints() reloads the page.
test.use({ timezoneId: "Asia/Seoul" });
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-19T20:00:00+09:00"));
});

for (const width of [320, 390, 430]) {
  test(`V3.2 constellation viewer preserves image geometry and keyboard access at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await openHome(page);
    const button = page.getByRole("button", { name: /나의 별자리 STAGE 1/ });
    await expect(button).toBeEnabled();
    await button.focus();
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("dialog", { name: "나의 별자리" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "첫 번째 별빛" })).toBeVisible();
    await expect(dialog.getByText("0 ~ 6점")).toHaveCount(0);
    await expect(dialog.locator(".constellation-stage-mark")).toHaveText("STAGE 1");
    await expect(dialog.getByText("0점", { exact: true })).toBeVisible();
    await expect(dialog.getByText("다음 단계까지")).toContainText("7점");
    const art = dialog.locator("img");
    await expect(art).toBeVisible();
    // Next/Image may deliver a responsive optimized width: verify aspect, not a fixed decoded width.
    await expect.poll(async () => art.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    const intrinsicRatio = await art.evaluate((el) => {
      const image = el as HTMLImageElement;
      return image.naturalHeight / image.naturalWidth;
    });
    expect(intrinsicRatio).toBeCloseTo(1.5, 1);
    const widths = await page.evaluate(() => ({
      body: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    expect(widths.body).toBeLessThanOrEqual(widths.viewport);
    expect(await dialog.locator(".constellation-scene").evaluate((el) =>
      Math.round(el.getBoundingClientRect().height / el.getBoundingClientRect().width * 100),
    )).toBe(150);
    if (process.env.V0_CAPTURE_CONSTELLATION_SCREENSHOTS === "1" && width === 390) {
      await page.screenshot({ path: "/tmp/v0-workspace/browser/screenshots/constellation-stage-01-reviewed.png" });
    }

    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(button).toBeFocused();
  });
}

for (const width of [320, 390, 430, 1280]) {
  for (const theme of ["light", "dark"] as const) {
    test(`Stage 6 preserves its approved portrait 2:3 artwork at ${width}px in ${theme} theme`, async ({ page }) => {
      await page.setViewportSize({ width, height: 820 });
      await openHome(page);
      await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
      await seedConstellationPoints(page, 200);
      if (theme === "dark") await page.getByRole("button", { name: "다크 모드로 전환" }).click();
      await page.getByRole("button", { name: /나의 별자리 STAGE 6/ }).click();
      const dialog = page.getByRole("dialog", { name: "나의 별자리" });
      await expect(dialog.getByRole("heading", { name: "빛나는 은하" })).toBeVisible();
      await expect(dialog.getByText("200점", { exact: true })).toBeVisible();
      await expect(dialog.locator(".constellation-growth-complete")).toHaveText("별빛은 앞으로도 조금씩 더 풍성해져요.");
      const artwork = dialog.locator("[data-constellation-stage='6']");
      const image = artwork.locator("img");
      await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      const ratio = await artwork.evaluate((element) => element.getBoundingClientRect().height / element.getBoundingClientRect().width);
      expect(ratio).toBeCloseTo(1.5, 1);
      await expect(image).toHaveCSS("object-fit", "contain");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      if (process.env.V0_CAPTURE_CONSTELLATION_SCREENSHOTS === "1" && width === 390 && theme === "light") {
        await page.screenshot({ path: "/tmp/v0-workspace/browser/screenshots/constellation-stage-06-reviewed.png" });
      }
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: /나의 별자리 STAGE 6/ })).toBeFocused();
    });
  }
}

for (const { width, height } of [
  { width: 320, height: 640 },
  { width: 390, height: 720 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 1280, height: 900 },
]) {
  for (const theme of ["light", "dark"] as const) {
    test(`growth layout, artwork and zoom at ${width}×${height} in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openHome(page);
      await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
      if (theme === "dark") await page.getByRole("button", { name: "다크 모드로 전환" }).click();

      for (const { stage, points } of [
        { stage: 1, points: 0 }, { stage: 2, points: 7 },
        { stage: 3, points: 20 }, { stage: 4, points: 50 },
        { stage: 5, points: 100 }, { stage: 6, points: 200 },
      ]) {
        if (points) await seedConstellationPoints(page, points);
        const opener = page.getByRole("button", { name: new RegExp(`나의 별자리 STAGE ${stage}`) });
        await expect(opener).toBeVisible();
        await opener.click();
        const dialog = page.getByRole("dialog", { name: "나의 별자리" });
        const artwork = dialog.locator(`[data-constellation-stage='${stage}']`);
        const image = artwork.locator("img");
        await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
        await expect(image).toHaveCSS("object-fit", "contain");
        expect(decodeURIComponent(await image.getAttribute("src") ?? "")).toContain(`stage-0${stage}.webp`);
        const geometry = await artwork.evaluate((element) => {
          const image = element.querySelector("img") as HTMLImageElement;
          const rect = element.getBoundingClientRect();
          return { ratio: rect.height / rect.width, intrinsic: image.naturalHeight / image.naturalWidth, height: rect.height };
        });
        expect(geometry.ratio).toBeCloseTo(1.5, 1);
        expect(geometry.intrinsic).toBeCloseTo(1.5, 1);
        if (width < 620) {
          expect(geometry.height).toBeGreaterThanOrEqual(296);
          expect(geometry.height).toBeLessThanOrEqual(383);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        if (width === 390 && height === 844) {
          // V5 adds a deliberate 44px preview entry below the approved artwork.
          // Preserve the art geometry and allow a short scroll to reach it
          // instead of shrinking the user's approved 2:3 illustrations.
          const overflow = await dialog.evaluate((element) => element.scrollHeight - element.clientHeight);
          expect(overflow).toBeLessThanOrEqual(80);
          const previewEntry = dialog.getByRole("button", { name: "별빛 카드 만들기" });
          await previewEntry.scrollIntoViewIfNeeded();
          await expect(previewEntry).toBeInViewport();
        }
        if (width === 320 && height === 640) {
          await dialog.locator(".constellation-growth-summary").scrollIntoViewIfNeeded();
          await expect(dialog.locator(".constellation-growth-summary")).toBeInViewport();
        }
        if (stage === 2 || stage === 6) {
          const trigger = dialog.getByRole("button", { name: `${stage === 2 ? "별이 모이는 밤" : "빛나는 은하"} 원화 크게 보기` });
          await trigger.click();
          const zoom = page.getByRole("dialog", { name: /원화 확대 감상/ });
          await expect(zoom).toBeVisible();
          await expect(zoom.locator("img")).toHaveCSS("object-fit", "contain");
          if (width === 390 && height === 844 && theme === "light") {
            await zoom.getByRole("button", { name: "확대 감상 닫기" }).click();
            await expect(trigger).toBeFocused();
            await page.screenshot({ path: `/tmp/v0-workspace/browser/screenshots/growth-after-stage-0${stage}-390x844.png`, animations: "disabled" });
          } else {
            await page.keyboard.press("Escape");
            await expect(trigger).toBeFocused();
          }
          await expect(dialog).toBeVisible();
          await expect(zoom).toHaveCount(0);
        }
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        await expect(opener).toBeFocused();
      }
    });
  }
}

test("earned Stage 2 appears once, then undo and reload do not celebrate", async ({ page }) => {
  await previousInstall(page);
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await seedConstellationPoints(page, 6);
  await expect(page.locator(".constellation-stage-celebration")).toHaveCount(0);
  await page.getByRole("heading", { name: "독서 30분 & TOP 50 책장", exact: true }).click();
  await completeFromDetail(page);
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 2/ })).toBeVisible();
  await expect(page.locator(".constellation-stage-celebration")).toHaveText(/별자리가 한층 밝아졌어요 · STAGE 2/);
  await expect(page.locator(".starlit-card")).toHaveClass(/starlit-card-celebrating/);
  const card = page.getByRole("dialog", {name: /한 단계 올랐어요/});
  await expect(card).toContainText("7점 달성");
  await card.getByRole("button", {name: "계속하기"}).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 2/ })).toBeVisible();
  await expect(page.locator(".constellation-stage-celebration")).toHaveCount(0);
  await page.getByRole("button", { name: "완료한 습관 1개", exact: true }).click();
  await page.getByRole("heading", { name: "독서 30분 & TOP 50 책장", exact: true }).click();
  await completeFromDetail(page, false);
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await expect(page.locator(".constellation-stage-celebration")).toHaveCount(0);
});

test("Stage 6 afterglow grows deterministically without changing the approved image", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await seedConstellationPoints(page, 200);
  await page.getByRole("button", { name: /나의 별자리 STAGE 6/ }).click();
  const card = page.locator(".constellation-card");
  const base = await card.evaluate((el) => getComputedStyle(el.querySelector(".constellation-afterglow span")!).opacity);
  const image = await card.locator("img").getAttribute("src");
  await page.keyboard.press("Escape");
  await seedConstellationPoints(page, 500);
  await page.getByRole("button", { name: /나의 별자리 STAGE 6/ }).click();
  const enriched = await card.evaluate((el) => getComputedStyle(el.querySelector(".constellation-afterglow span")!).opacity);
  expect(Number(enriched)).toBeGreaterThan(Number(base));
  expect(await card.locator("img").getAttribute("src")).toBe(image);
  await page.screenshot({ path: "/tmp/v0-workspace/browser/screenshots/growth-stage-06-500-390x844.png", animations: "disabled" });
  await page.reload();
  await page.getByRole("button", { name: /나의 별자리 STAGE 6/ }).click();
  expect(await card.evaluate((el) => getComputedStyle(el.querySelector(".constellation-afterglow span")!).opacity)).toBe(enriched);
});

test("artwork failure retains an accessible stage label", async ({ page }) => {
  await page.route(/(?:\/_next\/image|stage-01\.webp)/, (route) => route.abort());
  await openHome(page);
  await page.getByRole("button", { name: /나의 별자리 STAGE 1/ }).click();
  await expect(page.getByRole("img", { name: /첫 번째 별빛 별자리 아트를 불러올 수 없습니다/ })).toBeVisible();
});

test("reduced motion keeps the artwork and removes panel animation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openHome(page);
  await page.getByRole("button", { name: /나의 별자리 STAGE 1/ }).click();
  const dialog = page.getByRole("dialog", { name: "나의 별자리" });
  await expect(dialog.locator("img")).toBeVisible();
  await expect(dialog).toHaveCSS("animation-name", "none");
});

test("growth derives from real check-only completion and survives reload without counting demo", async ({ page }) => {
  await previousInstall(page);
  await page.getByRole("button", { name: /나의 별자리 STAGE 1/ }).click();
  const dialog = page.getByRole("dialog", { name: "나의 별자리" });
  await expect(dialog.getByText("0점", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "닫기", exact: true }).click();

  await page.getByRole("heading", { name: "독서 30분 & TOP 50 책장", exact: true }).click();
  await completeFromDetail(page);

  await page.getByRole("button", { name: /나의 별자리 STAGE 1/ }).click();
  await expect(dialog.getByText("1점", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await page.getByRole("button", { name: /나의 별자리 STAGE 1/ }).click();
  await expect(dialog.getByText("1점", { exact: true })).toBeVisible();
});

test("constellation stays readable in dark theme with actual-only home metrics", async ({ page }) => {
  await page.setViewportSize({ width: 395, height: 844 });
  await previousInstall(page);
  const hero = page.getByRole("region", { name: "나의 별자리 미리보기" });
  const completion = page.locator(".completion-metric .metric-value");
  await expect(hero).toContainText("첫 번째 별빛");
  await expect(completion).toHaveText("0/ 1");
  await page.getByRole("button", { name: "다크 모드로 전환" }).click();
  await page.getByRole("button", { name: /나의 별자리 STAGE 1/ }).click();
  const dialog = page.getByRole("dialog", { name: "나의 별자리" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("작은 별빛 하나가 태어나,")).toBeVisible();
  await expect(dialog.getByRole("progressbar", { name: /Stage 2/ })).toHaveAttribute("aria-valuenow", "0");
  await page.keyboard.press("Escape");
  await expect(hero).toContainText("첫 번째 별빛");
  await expect(completion).toHaveText("0/ 1");
});

for (const width of [320, 360, 390, 430]) {
  for (const theme of ["light", "dark"] as const) {
    test(`approved home teaser preserves all six stages at ${width}px in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 720 });
      await openHome(page);
      if (theme === "dark") await page.getByRole("button", { name: "다크 모드로 전환" }).click();
      for (const { stage, points, title } of [
        { stage: 1, points: 0, title: "첫 번째 별빛" },
        { stage: 2, points: 7, title: "별이 모이는 밤" },
        { stage: 3, points: 20, title: "별빛의 연결" },
        { stage: 4, points: 50, title: "나의 작은 별자리" },
        { stage: 5, points: 100, title: "찬란한 별자리" },
        { stage: 6, points: 200, title: "빛나는 은하" },
      ]) {
        if (points) await seedConstellationPoints(page, points);
        const card = page.getByRole("button", { name: `나의 별자리 STAGE ${stage} ${title} 열기` });
        await expect(card).toBeVisible();
        await expect(card.locator(".starlit-copy")).toHaveText(`STAGE ${stage}${title}`);
        const image = card.locator("img");
        await expect(image).toHaveAttribute("src", `/assets/home-constellation/stage-${String(stage).padStart(2, "0")}.webp`);
        await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBe(1950);
        const geometry = await card.evaluate((element) => {
          const rect = element.closest(".starlit-hero")!.getBoundingClientRect();
          const art = element.querySelector("img")!.getBoundingClientRect();
          const title = element.querySelector(".starlit-title")!.getBoundingClientRect();
          const arrow = element.querySelector(".starlit-arrow")!.getBoundingClientRect();
          return {
            width: rect.width, height: rect.height, artWidth: art.width, artHeight: art.height,
            titleRight: title.right, arrowLeft: arrow.left, arrowTop: arrow.top, titleBottom: title.bottom,
          };
        });
        expect(geometry.height).toBe(width === 320 ? 130 : 150);
        expect(geometry.artWidth).toBeCloseTo(geometry.width - 2, 0);
        expect(geometry.artHeight).toBeCloseTo(geometry.height - 2, 0);
        expect(geometry.arrowTop).toBeLessThan(geometry.titleBottom);
        expect(geometry.titleRight).toBeLessThan(geometry.width * 0.6 + (width - geometry.width) / 2);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await expect(image).toHaveCSS("object-fit", "contain");
      }
    });
  }
}

test("home teaser remains readable without artwork and opens by keyboard", async ({ page }) => {
  await page.route("**/assets/home-constellation/stage-01.webp", (route) => route.abort());
  await openHome(page);
  const card = page.getByRole("button", { name: "나의 별자리 STAGE 1 첫 번째 별빛 열기" });
  await expect(card).toContainText("첫 번째 별빛");
  await card.focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("dialog", { name: "나의 별자리" })).toBeVisible();
});


test("earned-stage gallery navigates only unlocked art and preserves live growth", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await seedConstellationPoints(page, 20);
  await page.getByRole("button", { name: /나의 별자리 STAGE 3/ }).click();
  const dialog = page.getByRole("dialog", { name: "나의 별자리" });
  await expect(dialog.getByRole("heading", { name: "별빛의 연결" })).toBeVisible();
  await expect(dialog.getByText("20점", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Stage 4/ })).toHaveCount(0);
  await dialog.getByRole("button", { name: "이전 별자리" }).click();
  await expect(dialog.getByRole("heading", { name: "별이 모이는 밤" })).toBeVisible();
  await expect(dialog.getByText("지난 별자리", { exact: true })).toBeVisible();
  await expect(dialog.getByText("7 ~ 19점")).toHaveCount(0);
  await expect(dialog.getByText("20점", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("progressbar", { name: /Stage 4/ })).toHaveAttribute("aria-valuenow", "20");
  await dialog.getByRole("button", { name: /별이 모이는 밤 원화 크게 보기/ }).click();
  const zoom = page.getByRole("dialog", { name: "별이 모이는 밤 원화 확대 감상" });
  await expect(zoom.locator("[data-constellation-stage='2']")).toBeVisible();
  await zoom.getByRole("button", { name: "확대 감상 닫기" }).click();
  await expect(dialog.getByRole("button", { name: "현재 별자리로" })).toHaveCount(0);
  const navigation = dialog.locator(".constellation-gallery-navigation");
  const card = dialog.locator(".constellation-card");
  const before = await card.boundingBox();
  const navBefore = await navigation.boundingBox();
  expect(before).not.toBeNull();
  expect(navBefore).not.toBeNull();
  await dialog.getByRole("button", { name: "Stage 1 첫 번째 별빛" }).click();
  await expect(dialog.getByRole("heading", { name: "첫 번째 별빛" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "이전 별자리" })).toBeDisabled();
  const after = await card.boundingBox();
  const navAfter = await navigation.boundingBox();
  expect(after!.height).toBeCloseTo(before!.height, 0);
  expect(navAfter!.height).toBeCloseTo(navBefore!.height, 0);
  await dialog.getByRole("button", { name: "Stage 3 별빛의 연결 (현재 단계)" }).click();
  await expect(dialog.getByRole("heading", { name: "별빛의 연결" })).toBeVisible();
  expect((await card.boundingBox())!.height).toBeCloseTo(before!.height, 0);
  expect((await navigation.boundingBox())!.height).toBeCloseTo(navBefore!.height, 0);
  await expect(dialog.getByRole("button", { name: "현재 별자리로" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "다음 별자리" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "다음 별자리" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /나의 별자리 STAGE 3/ }).click();
  await expect(page.getByRole("dialog", { name: "나의 별자리" }).getByRole("heading", { name: "별빛의 연결" })).toBeVisible();
});

test("gallery supports horizontal touch swipes and keeps vertical gestures available", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await seedConstellationPoints(page, 20);
  await page.getByRole("button", { name: /나의 별자리 STAGE 3/ }).click();
  const dialog = page.getByRole("dialog", { name: "나의 별자리" });
  const art = dialog.getByRole("button", { name: "별빛의 연결 원화 크게 보기" });
  await art.evaluate((el) => {
    const start = new Touch({ identifier: 1, target: el, clientX: 50, clientY: 160 });
    const end = new Touch({ identifier: 1, target: el, clientX: 140, clientY: 170 });
    el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [start], changedTouches: [start] }));
    el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: [end] }));
  });
  await expect(dialog.getByRole("heading", { name: "별이 모이는 밤" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: /원화 확대 감상/ })).toHaveCount(0);
  const previousArt = dialog.getByRole("button", { name: "별이 모이는 밤 원화 크게 보기" });
  await previousArt.evaluate((el) => {
    const start = new Touch({ identifier: 2, target: el, clientX: 120, clientY: 160 });
    const end = new Touch({ identifier: 2, target: el, clientX: 130, clientY: 250 });
    el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [start], changedTouches: [start] }));
    el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: [end] }));
  });
  await expect(dialog.getByRole("heading", { name: "별이 모이는 밤" })).toBeVisible();
});

test("stage gallery dot selectors have 44px touch targets without overflow at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openHome(page);
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await seedConstellationPoints(page, 200);
  await page.getByRole("button", { name: /나의 별자리 STAGE 6/ }).click();
  const dialog = page.getByRole("dialog", { name: "나의 별자리" });
  await expect(dialog.getByRole("button", { name: /Stage 6 빛나는 은하/ })).toBeVisible();
  const steps = dialog.locator(".constellation-gallery-step");
  await expect(steps).toHaveCount(3);
  for (const button of await steps.all()) {
    const colors = await button.evaluate((element) => {
      const dot = element.querySelector("span")!;
      const target = getComputedStyle(dot).backgroundColor;
      const theme = element.closest(".byeolharu")!;
      const token = element.getAttribute("aria-pressed") === "true" ? "--selection-bg" : "--control-bg";
      const probe = document.createElement("span");
      probe.style.backgroundColor = `var(${token})`;
      theme.appendChild(probe);
      const expected = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return { target, expected };
    });
    expect(colors.target).toBe(colors.expected);
    const bounds = await button.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.width).toBeGreaterThanOrEqual(44);
    expect(bounds!.height).toBeGreaterThanOrEqual(44);
  }
  const nav = await dialog.locator(".constellation-gallery-navigation").boundingBox();
  expect(nav).not.toBeNull();
  expect(nav!.x).toBeGreaterThanOrEqual(0);
  expect(nav!.x + nav!.width).toBeLessThanOrEqual(320);
  await dialog.getByRole("button", { name: "이전 별자리" }).click();
  await dialog.getByRole("button", { name: "이전 별자리" }).click();
  await dialog.getByRole("button", { name: "이전 별자리" }).click();
  await expect(dialog.getByRole("heading", { name: "별빛의 연결" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Stage 3 별빛의 연결/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "현재 별자리로" })).toHaveCount(0);
  const navHeightBefore = (await dialog.locator(".constellation-gallery-navigation").boundingBox())!.height;
  await dialog.getByRole("button", { name: "다음 별자리" }).click();
  await dialog.getByRole("button", { name: "다음 별자리" }).click();
  await dialog.getByRole("button", { name: "다음 별자리" }).click();
  await expect(dialog.getByRole("heading", { name: "빛나는 은하" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "다음 별자리" })).toBeDisabled();
  const navHeightAfter = (await dialog.locator(".constellation-gallery-navigation").boundingBox())!.height;
  expect(navHeightAfter).toBeCloseTo(navHeightBefore, 0);
});

test("constellation modal keeps four rounded corners on mobile and honors reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openHome(page);
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await seedConstellationPoints(page, 7);
  await page.getByRole("button", { name: /나의 별자리 STAGE 2/ }).click();
  const dialog = page.getByRole("dialog", { name: "나의 별자리" });
  const style = await dialog.evaluate((el) => {
    const css = getComputedStyle(el);
    const bounds = el.getBoundingClientRect();
    return { topLeft: css.borderTopLeftRadius, bottomLeft: css.borderBottomLeftRadius, bottomRight: css.borderBottomRightRadius, margin: bounds.left, right: window.innerWidth - bounds.right };
  });
  expect(parseFloat(style.topLeft)).toBeGreaterThanOrEqual(20);
  expect(parseFloat(style.bottomLeft)).toBeGreaterThanOrEqual(20);
  expect(parseFloat(style.bottomRight)).toBeGreaterThanOrEqual(20);
  expect(style.margin).toBeGreaterThan(0);
  expect(style.right).toBeGreaterThan(0);
  await dialog.getByRole("button", { name: "이전 별자리" }).click();
  await expect(dialog.locator(".constellation-gallery-enter")).toHaveCSS("animation-name", "none");
  await expect(dialog.getByRole("heading", { name: "첫 번째 별빛" })).toBeVisible();
});

test("hybrid scoring uses the dated plan, crosses the Stage on five actual completions, and persists undo", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-08T20:00:00+09:00"));
  await openHome(page);
  await expect(page.getByRole("button", { name: /나의 별자리 STAGE 1/ })).toBeVisible();
  await seedConstellationPoints(page, 4); // Four legacy days retain four points.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("byeolharu-v2");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const day = "2026-12-08";
      const tx = db.transaction("scopes", "readwrite");
      const store = tx.objectStore("scopes");
      const state = await new Promise<{ entities: Record<string, { kind: string; day: string }> }>((resolve, reject) => {
        const request = store.get("guest");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      // Test fixture only. Keep the actual app's past-day records and metadata.
      for (const [key, entity] of Object.entries(state.entities)) {
        if (entity.kind === "habits" || (entity.kind === "habit_entries" && entity.day === day)) delete state.entities[key];
      }
      for (let i = 0; i < 11; i++) {
        const id = `hybrid-fixture-${i}`;
        const definition = { title: `혼합 점수 습관 ${i + 1}`, icon: "⭐", timeGroup: "night", alarmEnabled: false, position: i, repeatDays: i === 10 ? [1] : [2] };
        const defKey = `habits::${id}`;
        Object.assign(state.entities, { [defKey]: { key: defKey, kind: "habits", id, day: "", data: definition, version: 1, deleted: false } });
        const entryKey = `habit_entries:${day}:${id}`;
        Object.assign(state.entities, { [entryKey]: { key: entryKey, kind: "habit_entries", id, day, data: { ...definition, completed: i < 4, rating: 0, memo: "" }, version: 1, deleted: false } });
      }
      store.put(state, "guest");
      await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); });
    } finally { db.close(); }
  });
  await page.reload();
  const first = page.getByRole("button", { name: /나의 별자리 STAGE 1/ });
  const dialog = page.getByRole("dialog", { name: "나의 별자리" });
  await first.click();
  await expect(dialog.locator(".constellation-growth-numbers strong")).toHaveText("6점"); // 4 legacy + 2 today
  await dialog.getByRole("button", { name: "닫기", exact: true }).click();
  await page.getByRole("heading", { name: "혼합 점수 습관 5", exact: true }).click();
  await completeFromDetail(page);
  const second = page.getByRole("button", { name: /나의 별자리 STAGE 2/ });
  await expect(second).toBeVisible();
  await expect(page.locator(".constellation-stage-celebration")).toHaveText(/STAGE 2/);
  await expect(page.locator("dialog.stage-rise")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.reload();
  await second.click();
  await expect(dialog.locator(".constellation-growth-numbers strong")).toHaveText("7점"); // 4 legacy + 3 today
  await dialog.getByRole("button", { name: "닫기", exact: true }).click();
  await page.locator(".normal-done-toggle").click();
  await page.getByRole("heading", { name: "혼합 점수 습관 5", exact: true }).click();
  await completeFromDetail(page, false);
  await first.click();
  await expect(dialog.locator(".constellation-growth-numbers strong")).toHaveText("6점");
  await expect(page.locator(".constellation-stage-celebration")).toHaveCount(0);
});

for (const [id,label,width] of [["deer","별빛 사슴",320],["whale","은하 고래",390],["worldtree","세계수",430]] as const) {
  for (const stage of [5,6]) {
    test(`stage rise ${id} · ${stage} grants the committed art once and preserves undo`, async ({page}) => {
      await page.setViewportSize({width, height:width === 320 ? 568 : 820});
      if (id === "whale") await page.emulateMedia({reducedMotion:"reduce"});
      await previousInstall(page, label);
      await expect(page.locator(".starlit-card")).toBeVisible();
      await seedConstellationPoints(page,stage === 5 ? 99 : 199,id);
      const card = page.getByRole("dialog", {name:stage === 5 ? /한 단계 올랐어요/ : /최종 단계 달성/});
      await expect(page.locator(".starlit-kicker")).toHaveText("STAGE " + (stage-1));
      await expect(card).toHaveCount(0);
      await page.getByRole("button",{name:/독서.*실천하기/}).click();
      await expect(card).toBeVisible();
      await expect(card).toHaveAttribute("data-collection", id);
      await expect(card.locator("header")).toContainText(label);
      if (stage === 6 && id === "deer") await card.locator(".rise-skip").click();
      if (stage === 6 && id === "whale") await expect(card.locator(".rise-skip")).toHaveCount(0);
      await expect(card.locator(".rise-result")).toContainText(stage === 5 ? "100점 달성" : "200점 달성");
      await expect(card.locator(".rise-next")).toBeInViewport({ratio:1});
      if (process.env.V0_CAPTURE_CONSTELLATION_SCREENSHOTS === "1")
        await page.screenshot({path:`/tmp/stage-${id}-${stage}.png`});
      if (stage === 6) {
        await card.getByRole("button",{name:"내 별자리 감상하기"}).click();
        await expect(page.locator(".rise-gallery")).toContainText(label);
        await page.keyboard.press("Escape");
        await card.getByRole("button",{name:"홈으로 돌아가기"}).click();
      } else {
        await card.getByRole("button",{name:"계속하기"}).click();
      }
      await expect(card).toHaveCount(0);
      await expect(page.locator(".starlit-card .stage-seal")).toHaveCount(stage === 6 ? 1 : 0);
      await expect(page.locator(".starlit-card .whale-core")).toHaveCount(stage === 6 && id === "whale" ? 1 : 0);
      if (process.env.V0_CAPTURE_CONSTELLATION_SCREENSHOTS === "1" && stage === 6)
        await page.screenshot({path:`/tmp/home-${id}.png`});
      await page.getByRole("button",{name:"실행 취소"}).click();
      await expect(page.locator(".starlit-kicker")).toHaveText("STAGE " + (stage-1));
      await expect(page.locator("dialog.stage-rise")).toHaveCount(0);
    });
  }
}
