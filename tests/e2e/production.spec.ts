import { openHome } from "./fixtures/open-home";
import { test, expect } from "@playwright/test";

test("switch comparison is unavailable in production", async ({ request }) => {
  const response = await request.get("/diagnostics/switch");
  expect(response.status()).toBe(404);
});

test("cloud-disabled mode keeps guest records available and callbacks fail closed", async ({
  page,
  request,
}) => {
  await openHome(page);
  await page.getByRole("button", { name: "계정 및 데이터 관리" }).click();
  await expect(
    page.getByText("클라우드 연결이 아직 설정되지 않았습니다."),
  ).toBeVisible();
  await expect(page.getByLabel("이메일", { exact: true })).toHaveCount(0);
  for (const path of ["/auth/confirm", "/auth/callback"]) {
    const response = await request.get(
      `${path}?next=https://attacker.example`,
      {
        maxRedirects: 0,
      },
    );
    expect(response.status()).toBe(503);
    expect(await response.text()).toBe("Application URL is not configured");
    expect(response.headers()["cache-control"]).toBe("private, no-store");
  }
});
test("production fonts are self-hosted and the cached shell preserves offline edits after reload", async ({
  page,
  context,
}) => {
  const externalFonts: string[] = [],
    localFonts: string[] = [],
    errors: string[] = [];
  context.on("request", (request) => {
    const u = new URL(request.url());
    if (/fonts\.(googleapis|gstatic)\.com/.test(u.hostname))
      externalFonts.push(u.hostname);
    if (u.pathname.endsWith(".woff2")) localFonts.push(u.hostname);
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await openHome(page);
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  await page
    .getByPlaceholder("예: 하루 10분 책 읽기")
    .fill("오프라인 생산 빌드");
  await page
    .getByRole("button", { name: "새 습관 추가하기", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "오프라인 생산 빌드", exact: true }),
  ).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener(
          "controllerchange",
          () => resolve(),
          { once: true },
        ),
      );
  });
  expect(
    await page.evaluate(
      async () => !!(await caches.match("/noto-color-emoji-colr.woff2")),
    ),
  ).toBe(true);
  expect(
    await page.evaluate(
      async () => !!(await caches.match("/starlit-night.png")),
    ),
  ).toBe(true);
  await expect.poll(() => localFonts.length).toBeGreaterThan(0);
  expect(externalFonts).toEqual([]);
  expect(localFonts.every((h) => h === "localhost")).toBe(true);
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: /전체/ }).click();
  await expect(
    page.getByRole("heading", { name: "오프라인 생산 빌드", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "오프라인 생산 빌드 실천하기", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "오프라인 생산 빌드 실천 취소", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  // The pressed state is optimistic; wait for the IndexedDB commit before reloading.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const request = indexedDB.open("byeolharu-v2");
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        try {
          const read = db
            .transaction("scopes")
            .objectStore("scopes")
            .get("guest");
          const state = await new Promise<
            | {
                entities: Record<
                  string,
                  { kind: string; data: { title?: string; rating?: number; completed?: boolean } }
                >;
              }
            | undefined
          >((resolve, reject) => {
            read.onsuccess = () => resolve(read.result);
            read.onerror = () => reject(read.error);
          });
          return Object.values(state?.entities ?? {}).some(
            (entity) =>
              entity.kind === "habit_entries" &&
              entity.data.title === "오프라인 생산 빌드" &&
              entity.data.completed === true && entity.data.rating === 0,
          );
        } finally {
          db.close();
        }
      }),
    )
    .toBe(true);
  const paintedPixels = await page.evaluate(async () => {
    await document.fonts.load('40px "Byeolharu Color Emoji"', "🌱");
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 80;
    const context = canvas.getContext("2d")!;
    context.font = '40px "Byeolharu Color Emoji"';
    context.fillText("🌱", 0, 50);
    return [...context.getImageData(0, 0, 80, 80).data].filter(
      (v, i) => i % 4 === 3 && v > 0,
    ).length;
  });
  expect(paintedPixels).toBeGreaterThan(100);
  await context.setOffline(false);
  await page.reload();
  await page.getByRole("tab", { name: /전체/ }).click();
  // Normal view folds completed entries by default; the saved offline
  // record must still be available in the completed group after reload.
  await expect(page.locator(".normal-done-toggle")).toBeVisible();
  await page.locator(".normal-done-toggle").click();
  await expect(
    page.getByRole("button", { name: "오프라인 생산 빌드 실천 취소", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

test("the Android announcement is readable as public copy from the packaged app origin", async ({ request }) => {
  const response = await request.get("/android-update.json", { headers: { Origin: "https://localhost" } });
  expect(response.ok()).toBe(true);
  expect(response.headers()["access-control-allow-origin"]).toBe("https://localhost");
  expect(response.headers()["access-control-allow-credentials"]).toBeUndefined();
  expect((await response.json()).features).toHaveLength(3);
});

test("the release email landing page returns only to the Play app", async ({ page }) => {
  await page.goto("/auth/android-return?from=android-release");
  const link = page.getByRole("link", { name: "별하루 앱으로 돌아가기" });
  await expect(link).toHaveAttribute("href", "intent://auth/return#Intent;scheme=byeolharu-return;package=app.byeolharu.android;end");
  await expect(link).toHaveAttribute("referrerpolicy", "no-referrer");
});
