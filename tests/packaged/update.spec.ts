import { siteOrigin, supabaseUrl } from "../../mobile/public-auth-config.json";
import { expect, test, type Page } from "@playwright/test";
import { openHome } from "../e2e/fixtures/open-home";
import { tourKey, tourDuration } from "../../lib/habits/native-app-update";
import announcement from "../../public/android-update.json";

async function setup(page: Page, mode = "offer", width = 390) {
  await page.setViewportSize({ width, height: width === 320 ? 640 : 825 });
  const time = new Date("2026-12-22T12:00:00+09:00");
  if (mode === "expiry") await page.clock.install({ time });
  else await page.clock.setFixedTime(time);
  // Only local release assets and the simulated notice are needed for this suite.
  await page.route(/^https?:\/\//, (route) =>
    new URL(route.request().url()).origin === "http://127.0.0.1:3884" ? route.continue() : route.abort(),
  );
  await page.route("**/android-update.json", (route) =>
    route.fulfill({
      json: mode === "mismatch" ? { ...announcement, versionCode: announcement.versionCode + 1 } : announcement,
      headers: { "Access-Control-Allow-Origin": "*" },
    }),
  );
  await page.addInitScript(
    ({ mode, width, code }) => {
      localStorage.setItem("byeolharu_v3_theme_mode", width === 320 ? "light" : "dark");
      localStorage.setItem("byeolharu_v1_day", "2026-12-22");
      localStorage.setItem(
        "byeolharu_v1_habits",
        JSON.stringify([
          {
            id: "demo",
            title: "물 마시기",
            timeGroup: "morning",
            icon: "🌱",
            completed: false,
            alarmEnabled: false,
            rating: 0,
            memo: "",
          },
        ]),
      );
      if (mode === "upgrade" || mode === "offline")
        Object.defineProperty(navigator, "onLine", { get: () => false });
      const upgraded = mode === "upgrade" || mode === "expiry";
      let status =
        mode === "qa" ? "unavailable" : upgraded ? "unknown" : mode === "fresh" ? "latest" : "available";
      const events: Record<string, (data: unknown) => void> = {};
      const plugin = "ByeolharuAppUpdate";
      const header = (name: string, methods: string[]) => ({
        name,
        methods: [
          ...methods.map((name) => ({ name, rtype: "promise" })),
          { name: "addListener", rtype: "callback" },
        ],
      });
      Object.assign(window, {
        androidBridge: {},
        Capacitor: {
          PluginHeaders: [
            header(plugin, ["installation", "check", "start", "complete"]),
            header("App", ["getLaunchUrl", "getState"]),
          ],
          nativeCallback: (
            _: string,
            method: string,
            opts: { eventName: string },
            cb: (data: unknown) => void,
          ) => {
            if (method === "addListener") events[opts.eventName] = cb;
            return opts.eventName;
          },
          nativePromise: async (name: string, method: string, options: { versionCode: number }) => {
            if (name !== plugin) return {};
            if (sessionStorage.getItem("restart") && method === "installation")
              return { versionCode: code, upgraded: true };
            if (sessionStorage.getItem("restart") && method === "check") return { status: "latest" };
            if (method === "installation") {
              if (mode === "qa") return { versionCode: 0, upgraded: false };
              if (sessionStorage.getItem("patch")) return { versionCode: code + 1, upgraded: true };
              return { versionCode: mode === "offer" ? 9 : code, upgraded: upgraded || mode === "offer" };
            }
            if (method === "check") return { status, versionCode: code };
            if (method === "start" && options.versionCode === code) {
              if (mode === "cancel") return { status: "canceled", versionCode: code };
              if (mode === "failure") throw Error("Play unavailable");
              status = "downloading";
              return { status: "started", versionCode: code };
            }
            if (method === "complete" && status === "downloaded") {
              sessionStorage.setItem("restart", "requested");
              return;
            }
            throw Error("Unexpected update request");
          },
        },
      });
      window.addEventListener("test-progress", () => events.updateChanged({ percent: 47 }));
      window.addEventListener("test-ready", () => {
        status = "downloaded";
        events.updateChanged({});
      });
    },
    { mode, width, code: announcement.versionCode },
  );
  await openHome(page);
}
const tap = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click({ timeout: 4000 });
test("Flexible download permits recording and requires explicit restart", async ({ page }) => {
  await setup(page);
  await expect(page.getByRole("dialog", { name: "별하루가 새로워졌어요" })).toBeVisible();
  await tap(page, "업데이트하기");
  await expect(page.getByRole("progressbar", { name: "업데이트 다운로드" })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("test-progress")));
  await expect(page.getByText("47%", { exact: true })).toBeVisible();
  await tap(page, "물 마시기 실천하기");
  await expect(page.locator(".normal-done-toggle")).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("test-ready")));
  await expect(page.getByText("업데이트 준비가 끝났어요.")).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem("restart"))).toBeNull();
  await tap(page, "다시 시작");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("restart"))).toBe("requested");
  await page.reload();
  await tap(page, "바로 시작하기");
  await page.locator(".normal-done-toggle").click();
  await expect(page.getByRole("button", { name: "물 마시기 실천 취소" })).toHaveAttribute("aria-pressed", "true");
});
test("snooze then ask once after three days and switch to banner", async ({ page }) => {
  await setup(page, "offer", 320);
  await expect(page.locator(".up-sheet")).toBeVisible();
  await page.screenshot({ animations: "disabled", path: test.info().outputPath("offer.png") });
  await tap(page, "나중에");
  await page.reload();
  await expect(page.locator("button.starlit-card")).toBeVisible();
  await expect(page.locator(".up-sheet")).toHaveCount(0);
  await page.clock.setFixedTime(new Date("2026-12-25T12:00:01+09:00"));
  await page.reload();
  await page.locator(".up-sheet").waitFor({ timeout: 4500 });
  await page.keyboard.press("Escape");
  await expect(page.locator(".up-sheet")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "업데이트", exact: true })).toBeVisible();
});
for (const width of [320, 390]) {
  test("offline upgrade, interactive examples, once and settings replay " + width, async ({ page }) => {
    await setup(page, "upgrade", width);
    await page.getByText("새로워진 별하루").waitFor({ timeout: 4000 });
    await page.screenshot({ animations: "disabled", path: test.info().outputPath("welcome.png") });
    await tap(page, "새로운 기능 살펴보기");
    await page.screenshot({ animations: "disabled", path: test.info().outputPath("weekly.png") });
    const fields = page.locator(".up-tour .wh-mode");
    const once = fields.getByRole("checkbox", { name: "하루 한 번만 인정" });
    const count = fields.getByRole("spinbutton", { name: "주간 횟수" });
    await expect(once).toBeChecked();
    await expect(count).toHaveAttribute("max", "7");
    await tap(page, "요일 지정");
    await tap(page, "직접 선택");
    await tap(page, "수요일");
    const weekdays = page.locator(".up-tour .repeat-weekdays button");
    await expect(weekdays).toHaveCount(7);
    const sizes = await weekdays.evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().toJSON()));
    expect(sizes.every(r => r.top === sizes[0].top && r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= width)).toBe(true);
    await page.screenshot({ animations: "disabled", path: test.info().outputPath("daily.png") });
    expect(await page.locator(".up-tour>section").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await tap(page, "주간 제한");
    await tap(page, "횟수 늘리기");
    await expect(count).toHaveValue("2");
    await expect(count).toHaveAttribute("max", "99");
    await expect(page.locator(".up-box")).toContainText("주 2회 이하");
    await once.check();
    await expect(count).toHaveAttribute("max", "6");
    await expect(page.locator(".up-box")).toContainText("주 2일 이하");
    await tap(page, "주간 목표");
    await expect(count).toHaveValue("3");
    await tap(page, "다음");
    const tour = page.locator(".up-tour");
    await expect(tour.locator(".hd-metric")).toHaveAttribute("aria-label", "3회 중 1회");
    await expect(tour.locator(".hd-edit, .up-chart")).toHaveCount(0);
    await page.screenshot({ animations: "disabled", path: test.info().outputPath("detail.png") });
    await tap(page, "최근 4주");
    const sheet = page.getByRole("dialog", { name: "주별 기록" });
    await expect(sheet.locator(".hd-week")).toHaveCount(4);
    await page.screenshot({ animations: "disabled", path: test.info().outputPath("weeks.png") });
    await sheet.locator(".hd-week").filter({ hasText: "12.07" }).click();
    await expect(sheet).toHaveCount(0);
    await expect(tour.locator(".hd-metric")).toHaveAttribute("aria-label", "3회 중 3회");
    await expect(tour.getByText("목표를 달성했어요")).toBeVisible();
    await tap(page, "최근 4주");
    await page.evaluate(() => document.querySelector<HTMLButtonElement>("dialog[open] [data-update-back]")!.click());
    await expect(sheet).toHaveCount(0);
    await expect(tour.locator(".hd-metric")).toHaveAttribute("aria-label", "3회 중 3회");
    await tap(page, "다음");
    await expect(tour.locator(".rec-level")).toContainText("1단계 → 3단계");
    await expect(tour.locator(".rec-art")).toHaveCSS("background-image", /stage-03/);
    await tap(page, "결산 카드 만들기");
    await expect(tour.getByRole("img", { name: /2025-01 별빛 42점/ })).toBeVisible();
    await tap(page, "확인");
    await tap(page, "연간 결산");
    await expect(tour.locator(".rec-level")).toContainText("1단계 → 6단계");
    await expect(tour.locator(".rec-chart button")).toHaveCount(12);
    await tap(page, "2월 13일, 월간 결산 보기");
    await expect(tour.locator(".rec-level")).toContainText("3단계 → 4단계");
    await tap(page, "연간 결산");
    await expect(page.getByRole("button", { name: "홈으로 가기" })).toBeInViewport({ ratio: 1 });
    await page.screenshot({ animations: "disabled", path: test.info().outputPath("tour.png") });
    await tap(page, "결산 카드 만들기");
    await expect(tour.getByRole("img", { name: /2025 별빛 482점, 199일 700회 실천/ })).toBeVisible();
    await expect(tour.locator(".rec-actions")).toHaveCount(0);
    await tap(page, "결산 카드 확대 보기");
    await page.keyboard.press("Escape");
    await expect(tour.locator(".rec-zoom")).toHaveCount(0);
    await expect(tour.locator("canvas")).toBeVisible();
    await page.screenshot({ animations: "disabled", path: test.info().outputPath("poster.png") });
    await page.keyboard.press("Escape");
    await tap(page, "홈으로 가기");
    await page.reload();
    await tap(page, "계정 및 데이터 관리");
    await tap(page, "앱 설정");
    await tap(page, "새로운 기능 다시 보기");
    await expect(page.getByRole("dialog", { name: "매일이 아니어도 괜찮아요" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "새로운 기능 다시 보기" })).toBeFocused();
  });
}
test("fresh Play installation has no welcome interruption", async ({ page }) => {
  await setup(page, "fresh");
  await tap(page, "계정 및 데이터 관리");
  await tap(page, "앱 설정");
  await expect(page.getByText("최신 버전이에요.")).toBeVisible();
  await expect(page.locator(".up-tour")).toHaveCount(0);
  await expect(page.getByText("새로운 기능 다시 보기")).toHaveCount(0);
  await page.evaluate(() => sessionStorage.setItem("patch", "1"));
  await page.reload();
  await settings(page);
  await expect(page.getByText("새로운 기능 다시 보기")).toHaveCount(0);
});

async function settings(page: Page) {
  await tap(page, "계정 및 데이터 관리");
  await tap(page, "앱 설정");
}

test("skipping, replaying and patching keep the original deadline, including an offline resume", async ({ page }) => {
  await setup(page, "upgrade");
  await tap(page, "바로 시작하기");
  await page.evaluate(() => sessionStorage.setItem("patch", "1"));
  await page.clock.setFixedTime(new Date("2027-01-01T11:59:59+09:00"));
  await page.reload();
  await settings(page);
  await tap(page, "새로운 기능 다시 보기");
  await page.clock.setFixedTime(new Date("2027-01-01T12:00:00+09:00"));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByText("매일이 아니어도 괜찮아요")).toBeVisible();
  await page.locator(".up-tour").getByRole("button", { name: "닫기", exact: true }).click();
  await expect(page.getByText("새로운 기능 다시 보기")).toHaveCount(0);
  await expect(page.locator(".app-update-settings")).toBeVisible();
  await page.reload();
  await settings(page);
  await expect(page.getByText("새로운 기능 다시 보기")).toHaveCount(0);
});

test("settings expires without navigation and no new welcome after process restart", async ({ page }) => {
  await setup(page, "expiry");
  await expect(page.getByText("새로워진 별하루")).toBeVisible();
  await page.reload();
  await settings(page);
  await expect(page.getByText("새로운 기능 다시 보기")).toBeVisible();
  await page.clock.fastForward(tourDuration);
  await expect(page.getByText("새로운 기능 다시 보기")).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), tourKey)).toBe("true");
});

test("a legacy seen flag or damaged preference cannot start a new ten-day window", async ({ page }) => {
  await page.addInitScript(key => {
    localStorage.setItem(key, sessionStorage.getItem("corrupt") ? "{broken" : "true");
  }, tourKey);
  await setup(page, "upgrade");
  await settings(page);
  await expect(page.getByText("새로운 기능 다시 보기")).toHaveCount(0);
  await page.evaluate(() => sessionStorage.setItem("corrupt", "1"));
  await page.reload();
  await settings(page);
  await expect(page.getByText("새로운 기능 다시 보기")).toHaveCount(0);
});

test("missing matching copy keeps the regular banner", async ({ page }) => {
  await setup(page, "mismatch");
  await expect(page.getByText("새 버전이 있어요.")).toBeVisible();
  await expect(page.locator(".up-sheet")).toHaveCount(0);
});
test("canceling Play does not immediately repeat the sheet", async ({ page }) => {
  await setup(page, "cancel");
  await tap(page, "업데이트하기");
  await expect(page.locator(".up-sheet")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "물 마시기 실천하기" })).toBeEnabled();
});
test("Play failure leaves an actionable retry without a blocking sheet", async ({ page }) => {
  await setup(page, "failure");
  await tap(page, "업데이트하기");
  await expect(page.getByText("업데이트를 다시 확인해 주세요.")).toBeVisible();
  await expect(page.locator(".up-sheet")).toHaveCount(0);
});
test("only test packages get non-Play preview for ten days without a Play offer", async ({ page }) => {
  await setup(page, "qa");
  await tap(page, "계정 및 데이터 관리");
  await tap(page, "앱 설정");
  await expect(page.locator(".app-update-settings")).toHaveCount(0);
  const info = await (await page.request.get("/build-info.json")).json();
  if (info.variant === "debug" || info.applicationId === "app.byeolharu.android.qa") {
    await tap(page, "새로운 기능 다시 보기");
    await expect(page.getByText("매일이 아니어도 괜찮아요")).toBeVisible();
    await page.locator(".up-tour").getByRole("button", { name: "닫기", exact: true }).click();
    await page.clock.setFixedTime(new Date("2027-01-01T12:00:00+09:00"));
    await page.reload();
    await settings(page);
  }
  await expect(page.getByText("새로운 기능 다시 보기")).toHaveCount(0);
});
test("offline offer cannot interrupt a local check", async ({ page }) => {
  await setup(page, "offline");
  await tap(page, "물 마시기 실천하기");
  await expect(page.locator(".normal-done-toggle")).toBeVisible();
  await expect(page.locator(".up-sheet")).toHaveCount(0);
});

test("tour gestures stay scoped and examples leave the guest store and recap flags unchanged", async ({ page }) => {
  await setup(page, "upgrade", 320);
  await tap(page, "새로운 기능 살펴보기");
  const snapshot = () => page.evaluate(async () => {
    const guest = await new Promise((resolve, reject) => {
      const request = indexedDB.open("byeolharu-v2");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const read = db.transaction("scopes").objectStore("scopes").get("guest");
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
        db.close();
      };
    });
    const flags = Object.keys(localStorage).filter(k => k.startsWith("byeolharu_recap_")).sort()
      .map(k => [k, localStorage.getItem(k)]);
    return { guest, flags };
  });
  const before = await snapshot();
  expect(before.guest).toBeTruthy();
  const tour = page.locator(".up-tour");
  const fits = async () => expect(await tour.locator(":scope > section").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.evaluate(() => document.documentElement.style.fontSize = "130%");
  await tap(page, "주간 제한");
  await tour.getByLabel("홈 위젯에 이 제한 습관 표시").check();
  await fits();
  await tap(page, "다음");
  await fits();
  await tour.locator(".hd-swipe").evaluate(el => {
    const touch = (clientX: number) => new Touch({ identifier: 1, target: el, clientX, clientY: 120 });
    el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [touch(80)] }));
    el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, changedTouches: [touch(200)] }));
  });
  await expect(tour.locator(".rv-period")).toContainText("지난주");
  await tap(page, "최근 4주");
  await page.keyboard.press("Escape");
  await expect(tour.locator(".hd-actions button")).toBeFocused();
  await tap(page, "다음");
  await tap(page, "연간 결산");
  await fits();
  await tap(page, "결산 카드 만들기");
  await tap(page, "결산 카드 확대 보기");
  await page.evaluate(() => document.querySelector<HTMLButtonElement>("dialog[open] [data-update-back]")!.click());
  await expect(tour.locator(".rec-zoom")).toHaveCount(0);
  await tap(page, "확인");
  await tap(page, "홈으로 가기");
  await expect(tour).toHaveCount(0);
  expect(await snapshot()).toEqual(before);
});

for (const signal of ["native-resume", "local-day-refresh"]) {
  test("Seoul year-end archive opens on a running Release via " + signal, async ({ page }) => {
    await setup(page, "fresh", 360);
    await tap(page, "물 마시기 실천하기");
    await expect(page.locator(".normal-done-toggle")).toBeVisible();
    await page.clock.setFixedTime(new Date("2027-01-02T04:59:59+09:00"));
    await page.reload();
    await page.locator("#home-review").click();
    await page.locator("#review-vault").click();
    await expect(page.locator(".vault-empty")).toContainText("1월 2일 오전 5시");
    await expect(page.locator(".vault-record")).toHaveCount(0);
    if (signal === "native-resume")
      await page.evaluate(() => window.dispatchEvent(new Event("byeolharu:native-pause")));
    await page.clock.setFixedTime(new Date("2027-01-02T05:00:00+09:00"));
    await page.evaluate(name => window.dispatchEvent(new Event("byeolharu:" + name)), signal);
    await expect(page.locator("#rec-2026-12")).toBeVisible();
    await page.locator(".vault-tabs button").last().click();
    await expect(page.locator("#rec-2026")).toBeVisible();
  });
}

for (const flow of ["signup", "recover"]) {
  test("Android " + flow + " requests the correct browser callback without delivering mail", async ({ page }) => {
    await setup(page, "fresh");
    const info = await (await page.request.get("/build-info.json")).json();
    const target = new URL("/auth/confirm", siteOrigin);
    if (flow === "recover") target.searchParams.set("next", "/auth/reset");
    target.searchParams.set("from", info.variant === "release" ? "android-release" : "android");
    const callbacks: (string | null)[] = [];
    await page.route(supabaseUrl + "/auth/v1/" + flow + "**", async route => {
      if (route.request().method() === "POST")
        callbacks.push(new URL(route.request().url()).searchParams.get("redirect_to"));
      await route.fulfill({ json: {}, headers: { "Access-Control-Allow-Origin": "*" } });
    });
    await tap(page, "계정 및 데이터 관리");
    if (flow === "recover") {
      await tap(page, "로그인");
      await tap(page, "비밀번호 찾기");
    } else await tap(page, "회원가입");
    await page.getByLabel("이메일", { exact: true }).fill("test@example.test");
    if (flow === "signup")
      await page.getByLabel("비밀번호", { exact: true }).fill("Test-" + crypto.randomUUID());
    await tap(page, flow === "recover" ? "재설정 메일 보내기" : "이메일로 회원가입");
    await expect(page.getByRole("heading", { name: flow === "recover" ? "메일을 확인해주세요" : "이메일 인증이 필요해요" })).toBeVisible();
    expect(callbacks).toEqual([target.href]);
  });
}
