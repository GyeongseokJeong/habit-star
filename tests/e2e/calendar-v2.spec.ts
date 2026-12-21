import { test, expect, type Page } from "@playwright/test";
import { seedConstellationPoints } from "./fixtures/constellation-points";
import { openHome } from "./fixtures/open-home";
import { readFile } from "node:fs/promises";
test.use({ timezoneId: "Asia/Seoul" });

async function calendar(page:Page) { await page.locator("#home-review").click(); await page.locator("#tab-matrix").click(); }
const choose = (page: Page) =>
  page.getByRole("button", { name: /습관 선택,/ }).click();
async function seed(
  page: Page,
  width: number,
  clock = "2026-12-20T12:00:00+09:00",
  theme = "dark",
) {
  await page.setViewportSize({ width, height: 840 });
  await page.clock.setFixedTime(new Date(clock));
  await page.addInitScript((theme) => {
    const habits = Array.from({ length: 13 }, (_, i) => ({
      id: "id-" + i,
      title:
        i === 0
          ? "물 마시기"
          : i === 12
            ? "아주 길게 테스트하는 개인 습관 이름입니다"
            : "습관 " + i,
      icon: "🌱",
      timeGroup: "morning",
      alarmEnabled: false,
      completed: i === 0,
      rating: 0,
      memo: i === 0 ? "비공개 메모" : "",
    }));
    localStorage.setItem("byeolharu_v1_day", "2026-12-20");
    localStorage.setItem("byeolharu_v1_habits", JSON.stringify(habits));
    localStorage.setItem("byeolharu_v3_theme_mode", theme);
    localStorage.setItem(
      "byeolharu_v1_history",
      JSON.stringify(
        Object.fromEntries(
          Array.from({ length: 15 }, (_, i) => [
            "2026-12-" + String(i + 1).padStart(2, "0"),
            habits.slice(0, 4).map((h, j) => ({ ...h, completed: j <= i % 4 })),
          ]),
        ),
      ),
    );
  }, theme);
  await openHome(page);
  await calendar(page);
}
for (const width of [320, 390, 430])
  test("filter, adjacent dates and clear " + width, async ({ page }, info) => {
    await seed(page, width);
    await expect(page.getByText(/12월 결산/)).toHaveCount(0);
    await expect(page.locator(".cal-v2 .day-tile.today")).toHaveCount(1);
    await expect(page.locator(".cal-v2 .weekday span").first()).toHaveText(
      "월",
    );
    await page.screenshot({
      path: info.outputPath("calendar.png"),
      fullPage: true,
    });
    await choose(page);
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("searchbox").fill("아주 길게");
    await dialog.getByRole("button", { name: /아주 길게/ }).click();
    await expect(page.locator(".cal-recap")).toHaveCount(0);
    await expect(page.locator(".cal-v2 .calendar-summary b")).toHaveText([
      "0일",
      "1일",
      "0%",
    ]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.getByRole("button", { name: "이전 달" }).click();
    await expect(page.locator(".cal-chip")).toContainText("아주 길게");
    await page.getByRole("button", { name: "이번 달로" }).click();
    await choose(page);
    await dialog.getByRole("button", { name: /물 마시기/ }).click();
    await page.locator(".day-tile.today").click();
    await expect(dialog.locator(".past-row")).toHaveCount(1);
    await expect(dialog).toContainText("비공개 메모");
    await expect(
      dialog.getByRole("button", { name: "다음 날" }),
    ).toBeDisabled();
    await dialog.getByRole("button", { name: "이전 날" }).click();
    await expect(dialog).toContainText("12월 19일");
    await expect(dialog).not.toContainText("비공개 메모");
    await dialog.getByRole("button", { name: "닫기" }).click();
    await page.getByRole("button", { name: "습관 필터 해제" }).click();
    await expect(page.getByText(/12월 결산/)).toHaveCount(0);
  });
test("announce card preparation and completion outside the busy preview", async ({
  page,
}) => {
  await seed(page, 320, "2027-01-02T05:00:00+09:00");
  await page.getByRole("button", { name: "12월 결산 보기" }).click();
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
      if (this.width !== 1080 || this.height !== 1350)
        return encode.call(this, callback, ...args);
      document.body.dataset.encoding = "pending";
      document.addEventListener(
        "finish-encoding",
        () => encode.call(this, callback, ...args),
        { once: true },
      );
    };
  });
  await page.getByRole("button", { name: "결산 카드 만들기" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-encoding", "pending");
  const status = page.locator(".cal-share > [role=status][aria-atomic=true]");
  await expect(page.locator(".rec-stage")).toHaveAttribute("aria-busy", "true");
  await expect(status).toHaveText("결산 카드를 준비하고 있어요");
  await page.evaluate(() => document.dispatchEvent(new Event("finish-encoding")));
  await expect(status).toHaveText("결산 카드가 완성됐어요");
  await expect(page.locator(".rec-stage")).toHaveAttribute("aria-busy", "false");
});

test("Android Back dismisses only the enlarged recap and restores the preview", async ({
  page,
}) => {
  // Run the actual WebView dispatcher against the rendered dialog.
  const java = await readFile("mobile/native/MainActivity.java.template", "utf8");
  const constant = java.match(/HANDLE_IN_APP_BACK_JS\s*=\s*([\s\S]*?);\s*\n/);
  if (!constant) throw Error("Missing Android back dispatcher");
  const dispatch = constant[1]
    .split(/\s*\+\s*\n/)
    .map((part) => JSON.parse(part.trim()))
    .join("");
  await seed(page, 320, "2027-01-02T05:01:00+09:00");
  await page.getByRole("button", { name: "12월 결산 보기" }).click();
  const make = page.getByRole("button", { name: "결산 카드 만들기" });
  await make.click();
  const enlarge = page.getByRole("button", { name: "결산 카드 확대 보기" });
  await enlarge.click();
  const dialog = page.getByRole("dialog", { name: "결산 카드 확대" });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(dispatch)).toBe("handled");
  await expect(dialog).toHaveCount(0);
  await expect(enlarge).toBeFocused();
  expect(await page.evaluate(dispatch)).toBe("handled");
  await expect(make).toBeFocused();
});

test("download a 4:5 aggregate PNG without titles or memos", async ({
  page,
}, info) => {
  await seed(page, 390, "2027-01-02T05:00:00+09:00");
  await page.getByRole("button", { name: "12월 결산 보기" }).click();
  await page.evaluate(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (...args) {
      document.body.dataset.drawn =
        (document.body.dataset.drawn ?? "") + args[0];
      draw.apply(this, args);
    };
  });
  await page.getByRole("button", { name: "결산 카드 만들기" }).click();
  const save = page.getByRole("button", { name: "이미지 저장" });
  await expect(save).toBeEnabled();
  const drawn = await page.locator("body").getAttribute("data-drawn");
  expect(drawn).toContain("2026년 겨울");
  expect(drawn).toContain("12월, 나의 별자리");
  expect(drawn).not.toMatch(/물 마시기|개인 습관|비공개 메모/);
  await page
    .locator(".cal-share")
    .screenshot({ path: info.outputPath("card.png") });
  const enlarge = page.getByRole("button", { name: "결산 카드 확대 보기" });
  await enlarge.click();
  const dialog = page.getByRole("dialog", { name: "결산 카드 확대" });
  await dialog.getByRole("button", { name: "확대", exact: true }).click();
  await expect(dialog).toContainText("150%");
  const area = dialog.getByRole("group", { name: /확대된 카드 이동/ });
  const image = area.locator("img");
  await expect(image).toHaveJSProperty("complete", true);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(area).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await expect(image).toHaveAttribute("style", /translate\(-48px,\s*-48px\)/);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowUp");
  await expect(image).toHaveAttribute("style", /translate\(0px,\s*0px\)/);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Home");
  await expect(dialog).toContainText("100%");
  await expect(image).toHaveAttribute("style", /translate\(0px,\s*0px\)/);
  await page.keyboard.press("Escape");
  await expect(enlarge).toBeFocused();
  const download = page.waitForEvent("download");
  await save.click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("byeolharu-month-2026-12.png");
  const png = await readFile(await file.path());
  expect(png.readUInt32BE(16)).toBe(1080);
  expect(png.readUInt32BE(20)).toBe(1350);
});
test("goal and limit observations, then four-week review back to filtered calendar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00+09:00"));
  await openHome(page);
  for (const [title, mode] of [
    ["러닝", "주간 목표"],
    ["음주 줄이기", "주간 제한"],
  ]) {
    await page.locator(".add-button").click();
    const form = page.getByRole("dialog");
    await form.getByPlaceholder("예: 하루 10분 책 읽기").fill(title);
    await form.getByRole("button", { name: mode, exact: true }).click();
    await form.getByRole("button", { name: "새 습관 추가하기" }).click();
    await expect(form).toHaveCount(0);
    await page
      .locator("#weekly-habits .wh-card")
      .filter({ hasText: title })
      .locator(".wh-action")
      .click();
  }
  await calendar(page);
  await expect(page.locator(".calendar-summary b").nth(1)).toHaveText("1회");
  await expect(page.locator(".wh-dot")).toHaveCount(1);
  await choose(page);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /음주 줄이기/ })
    .click();
  await expect(page.locator(".cal-limited")).toHaveCount(1);
  await expect(page.locator(".cal-weeks button")).toHaveCount(5);
  await page.locator(".cal-weeks button:enabled").last().click();
  await expect(page.getByRole("dialog")).toContainText("기록 1회");
  await expect(page.getByRole("dialog")).not.toContainText("러닝");
  await page.getByRole("button", { name: "닫기", exact: true }).click();
  await page.clock.setFixedTime(new Date("2026-12-21T05:00:00+09:00"));
  await page.reload();
  await calendar(page);
  await page.locator("#cal-review").click();
  await page.getByText("최근 4주 비교 ›").click();
  await expect(page.locator(".rv-week.rv-dates small")).toHaveCount(5);
  await page.getByLabel("러닝 상세").click();
  await page.getByRole("button",{name:"달력에서 보기"}).click();
  await expect(page.locator(".cal-chip")).toContainText("러닝");
  await page.getByLabel("홈으로 돌아가기").click();
  await page.getByRole("button", { name: "이번 주 현황", exact: true }).click();
  await page.getByRole("button", { name: "최근 4주 돌아보기" }).click();
  await page.getByLabel("러닝 상세").click();
  await page.getByRole("button",{name:"달력에서 보기"}).click();
  await expect(page.locator(".cal-chip")).toContainText("러닝");
  await expect(page.locator(".cal-chip.selected")).toHaveCount(1);
  await page.getByLabel("홈으로 돌아가기").click();
  await calendar(page);
  await expect(page.locator(".cal-chip.selected")).toHaveCount(0);
});

test("the calendar moves into the new year at the 05:00 record boundary", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2027-01-01T04:59:00+09:00"));
  await openHome(page);
  await calendar(page);
  await expect(page.locator(".cal-month")).toContainText("2026년 12월");
  await expect(page.locator('[aria-current="date"]')).toHaveText("31");
  await page.clock.setFixedTime(new Date("2027-01-01T05:00:00+09:00"));
  await page.reload();
  await calendar(page);
  await expect(page.locator(".cal-month")).toContainText("2027년 1월");
  await expect(page.locator('[aria-current="date"]')).toHaveText("1");
  await expect(page.getByRole("button", { name: "다음 달" })).toBeDisabled();
});

test("horizontal touch changes month, vertical motion preserves selection and review restores focus", async ({
  page,
}) => {
  await seed(page, 390);
  const grid = page.locator(".calendar-grid.days");
  async function gesture(x: number, y: number) {
    await grid.evaluate(
      (el, { x, y }) => {
        const point = (clientX: number, clientY: number) =>
          new Touch({ identifier: 1, target: el, clientX, clientY });
        el.dispatchEvent(
          new TouchEvent("touchstart", {
            bubbles: true,
            touches: [point(100, 100)],
          }),
        );
        el.dispatchEvent(
          new TouchEvent("touchend", {
            bubbles: true,
            changedTouches: [point(x, y)],
          }),
        );
      },
      { x, y },
    );
  }
  await gesture(172, 250);
  await expect(page.locator(".cal-month")).toContainText("12월");
  await gesture(200, 106);
  await expect(page.locator(".cal-month")).toContainText("11월");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.locator("#cal-review").click();
  await expect(page.locator("#cal-review")).toBeFocused();
  await page.locator("#tab-matrix").click();
  await expect(page.locator("#tab-matrix")).toBeFocused();
  await expect(page.locator(".cal-month")).toContainText("11월");
});

test("record midnight does not prematurely close the month or year", async ({
  page,
}) => {
  await seed(page, 320, "2027-01-01T04:59:59+09:00");
  await expect(page.locator(".cal-month")).toContainText("12월");
  await expect(page.locator(".rec-entry")).toHaveCount(0);
});
test("closed month, year chart, yearly export, return and archived access", async ({
  page,
}, info) => {
  await seed(page, 320, "2027-01-02T05:01:00+09:00");
  const month = page.getByRole("button", {
    name: "12월 결산 보기",
    exact: true,
  });
  const back = page.getByRole("button", { name: "뒤로 가기", exact: true });
  await month.click();
  await expect(page.locator(".rec-art")).toContainText("12월의 별빛");
  await expect(page.locator(".monthly-footprint")).toBeHidden();
  await page.screenshot({
    path: info.outputPath("monthly.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "2026년 연간 결산 보기" }).click();
  await expect(page.locator(".rec-chart button")).toHaveCount(12);
  await expect(page.locator(".rec-chart button:disabled")).toHaveCount(11);
  await expect(page.locator(".rec-chart .peak")).toHaveText("12");
  await expect(page.locator(".rec-metrics")).toContainText("16일");
  await page.screenshot({
    path: info.outputPath("annual.png"),
    animations: "disabled",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "결산 카드 만들기" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "이미지 저장" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("byeolharu-year-2026.png");
  const png = await readFile(await file.path());
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350]);
  await back.click();
  await page.locator(".rec-chart .peak").click();
  await page.getByText("습관별 상세 기록").click();
  await expect(page.locator(".monthly-footprint")).toBeVisible();
  const query = page.getByLabel("월간 습관 검색");
  await query.fill("없는 습관");
  await expect(page.getByText("검색 결과가 없어요.")).toBeVisible();
  await query.fill("물 마시기");
  const habit = page.locator("button.monthly-footprint-row");
  await expect(habit).toHaveCount(1);
  await habit.click();
  await page.getByRole("button", { name: "결산으로 돌아가기" }).click();
  await expect(habit).toBeFocused();
  await expect(query).toHaveValue("물 마시기");
  await back.click();
  await expect(page.locator(".rec-chart")).toBeVisible();
  await back.click();
  await expect(page.locator(".rec-art")).toContainText("12월의 별빛");
  await back.click();
  await expect(page.locator(".cal-month")).toContainText("1월");
  await expect(page.locator(".rec-entry")).toHaveCount(0);
  await page.reload();
  await calendar(page);
  await expect(page.locator(".rec-entry")).toHaveCount(0);
  await page.getByRole("button", { name: "이전 달" }).click();
  await expect(month).toBeVisible();
  await expect(
    page.getByRole("button", { name: "2026년 연간 결산 보기" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "이전 달" }).click();
  await expect(
    page.getByRole("button", { name: "11월 결산 보기" }),
  ).toHaveCount(0);
});

test("all annual month controls keep 44px targets on mobile", async ({
  page,
}, info) => {
  await seed(page, 320, "2027-01-02T09:00:00+09:00");
  await seedConstellationPoints(page, 12, "whale");
  await calendar(page);
  await page.getByRole("button", { name: "2026년 연간 결산 보기" }).click();
  const chart = page.locator(".rec-chart");
  const buttons = chart.getByRole("button");
  await expect(buttons).toHaveCount(12);
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 840 });
    const bounds = await buttons.evaluateAll((nodes) =>
      nodes.map((node) => {
        const { width, height, left, right, top, bottom } =
          node.getBoundingClientRect();
        return { width, height, left, right, top, bottom };
      }),
    );
    for (const [i, box] of bounds.entries()) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(width);
      const previous = bounds[i - 1];
      if (previous)
        expect(box.top >= previous.bottom || box.left >= previous.right).toBe(
          true,
        );
    }
    expect(await chart.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    await chart.screenshot({
      path: info.outputPath("annual-" + width + ".png"),
      animations: "disabled",
    });
  }
  await page.setViewportSize({ width: 320, height: 840 });
  for (const month of [11, 12]) {
    await buttons.nth(month - 1).click();
    await expect(page.locator(".rec-art")).toContainText(month + "월의 별빛");
    await page.getByRole("button", { name: "뒤로 가기", exact: true }).click();
  }
});

test("annual artwork stays visible after a narrow selector remount", async ({
  page,
}) => {
  await seed(page, 320, "2027-01-02T09:00:00+09:00");
  await seedConstellationPoints(page, 12, ["whale", "worldtree"]);
  await calendar(page);
  await page.getByRole("button", { name: "2026년 연간 결산 보기" }).click();
  await page.getByRole("button", { name: "결산 카드 만들기" }).click();
  const strip = page.locator(".rec-options");
  const options = strip.getByRole("button");
  await expect(options).toHaveCount(3);
  const last = options.last();
  const before = await strip.evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
    return el.scrollLeft;
  });
  expect(before).toBeGreaterThan(0);
  await last.click();
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 1 });
  expect(await strip.evaluate((el) => el.scrollLeft)).toBe(before);
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await expect(options.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(options.nth(1)).toBeFocused();
  await expect(options.nth(1)).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("button", { name: "이미지 저장" })).toBeEnabled();
});

test("annual artwork selection changes only the card, and a missing seasonal layer can be retried", async ({
  page,
}, info) => {
  await seed(page, 390, "2027-01-02T09:00:00+09:00");
  await seedConstellationPoints(page, 12, "whale");
  await calendar(page);
  await page.getByRole("button", { name: "2026년 연간 결산 보기" }).click();
  const metrics = await page.locator(".rec-metrics").innerText();
  await expect(page.locator(".rec-collections>button")).toHaveCount(2);
  await page.locator(".rec-collections").getByRole("button",{name:/은하 고래/}).click();
  await expect(page.locator(".rec-art")).toContainText("은하 고래");
  expect(await page.locator(".rec-metrics").innerText()).toBe(metrics);
  await page.locator(".rec-collections").getByRole("button",{name:/별빛 사슴/}).click();
  await page.getByRole("button", { name: "결산 카드 만들기" }).click();
  const save = page.getByRole("button", { name: "이미지 저장" });
  await expect(save).toBeEnabled();
  const options = page.locator(".rec-options");
  await expect(
    options.getByRole("button", { name: "별빛 사슴" }),
  ).toHaveAttribute("aria-pressed", "true");
  const canvas = page.locator(".cal-share canvas");
  const original = await canvas.getAttribute("aria-label");
  const sample = () =>
    canvas.evaluate((el: HTMLCanvasElement) =>
      el.toDataURL().slice(80000, 80150),
    );
  const deer = await sample();
  await options.getByRole("button", { name: "은하 고래" }).click();
  await expect(save).toBeEnabled();
  expect(await sample()).not.toBe(deer);
  await expect(canvas).toHaveAttribute("aria-label", original!);
  await page.screenshot({
    path: info.outputPath("year-card.png"),
    fullPage: true,
  });
  await page.keyboard.press("Escape");
  await expect(page.locator(".rec-art")).toContainText("별빛 사슴");
  expect(await page.locator(".rec-metrics").innerText()).toBe(metrics);
  await page.locator(".rec-chart .peak").click();
  await page.route("**/assets/recap/winter.webp", (route) => route.abort(), {
    times: 1,
  });
  await page.getByRole("button", { name: "결산 카드 만들기" }).click();
  await expect(save).toBeDisabled();
  await page.getByRole("button", { name: "다시 시도", exact: true }).click();
  await expect(save).toBeEnabled();
});

test("slow PNG retries independently and a completed card is reused", async ({
  page,
}) => {
  await seed(page, 360, "2027-01-02T05:00:00+09:00");
  await page.getByRole("button", { name: "12월 결산 보기" }).click();
  await page.evaluate(() => {
    Object.defineProperties(navigator, {
      canShare: {
        value: ({ files }: ShareData) => files?.[0]?.type === "image/png",
      },
      share: {
        value: () =>
          new Promise<void>((resolve) =>
            window.addEventListener("finish-share", () => resolve(), {
              once: true,
            }),
          ),
      },
    });
    const paint = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (cb, ...args) {
      if (this.width !== 1080 || this.height !== 1350)
        return paint.call(this, cb, ...args);
      const counter = Number(document.body.dataset.count ?? 0) + 1;
      document.body.dataset.count = String(counter);
      if (counter === 1) {
        document.addEventListener("release-old", () => cb(null), {
          once: true,
        });
        return;
      }
      paint.call(this, cb, ...args);
    };
  });
  const make = page.getByRole("button", { name: "결산 카드 만들기" });
  await make.click();
  const save = page.getByRole("button", { name: "이미지 저장" });
  await expect(page.locator(".rec-sky-caption")).toHaveText(
    "카드를 완성하고 있어요",
    { timeout: 6500 },
  );
  const share = page.getByRole("button", { name: "공유", exact: true });
  await expect(save).toBeDisabled();
  await expect(share).toBeDisabled();
  const width = await save.evaluate((button) => button.clientWidth);
  await page.locator(".rec-recovery button").click({ timeout: 12000 });
  await expect(save).toBeEnabled();
  expect(await save.evaluate((button) => button.clientWidth)).toBe(width);
  await share.click();
  await expect(share).toBeDisabled();
  await expect(save).toBeDisabled();
  await page.evaluate(() => window.dispatchEvent(new Event("finish-share")));
  await expect(save).toBeEnabled();
  await page.evaluate(() => document.dispatchEvent(new Event("release-old")));
  await expect(page.locator(".rec-recovery")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await make.click();
  await expect(save).toBeEnabled();
  await expect(page.locator("body")).toHaveAttribute("data-count", "2");
});

test("the archive remains reachable when arrivals are collapsed", async ({
  page,
}) => {
  await seed(page, 320, "2027-01-02T05:05:00+09:00");
  await page.getByRole("button", { name: "보관함 접기" }).click();
  await expect(page.locator(".rec-entry")).toHaveCount(0);
  await page.locator("#rec-browse").click();
  await expect(
    page.getByRole("heading", { name: "별빛 보관함" }),
  ).toBeVisible();
  await page.locator(".vault-tabs button").first().click();
  const row = page.locator("#rec-2026-12");
  await row.click();
  await expect(page.locator(".rec-art")).toContainText("12월의 별빛");
  await page.keyboard.press("Escape");
  await expect(row).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator("#rec-browse")).toBeFocused();
});

test("monthly milestones and annual representatives keep image-free lists", async ({
  page,
}, info) => {
  await seed(page, 360, "2027-01-03T06:00:00+09:00");
  await seedConstellationPoints(page, 200);
  await calendar(page);
  await page.locator("#rec-browse").click();
  await expect(page.locator(".yearly .vault-medal")).toHaveCount(0);
  await page.locator(".vault-tabs button").first().click();
  const rows = page.locator(".vault-record");
  expect(await rows.count()).toBeGreaterThan(4);
  const medals = page.locator(".vault-medal");
  expect(await medals.count()).toBe(0);
  await expect(page.locator(".vault-stage").first()).toBeVisible();
  expect(await medals.count()).toBeLessThan(await rows.count());
  await page.screenshot({
    path: info.outputPath("archive.png"),
    fullPage: true,
  });
});

test("first archive hint expires without hiding or reading the other recap", async ({
  page,
}) => {
  await seed(page, 320, "2027-01-04T06:00:00+09:00");
  await page.locator("#rec-2026-12").click();
  await page.locator("#rec-back").click();
  const entry = page.locator("#rec-browse");
  await expect(entry).toBeFocused();
  await expect(entry).toContainText("지난 결산은 여기서 다시 볼 수 있어요");
  await expect(entry).toContainText("새 결산");
  await expect(page.locator("#cal-review")).toBeEnabled();
  await expect(entry).not.toContainText("다시 볼 수 있어요", { timeout: 6500 });
  await expect(entry).toContainText("새 결산");
  await entry.click();
  await expect(page.locator("#rec-2026")).toBeVisible();
  await page.locator("#rec-back").click();
  await expect(entry).not.toContainText("다시 볼 수 있어요");
  await expect(entry).toContainText("새 결산");
});

test("first direct return shows the archive once and leaves review available", async ({
  page,
}) => {
  await seed(page, 320, "2027-01-02T05:05:00+09:00");
  await page.getByRole("button", { name: "12월 결산 보기" }).click();
  await page.getByRole("button", { name: "2026년 연간 결산 보기" }).click();
  await page.locator("#rec-back").click();
  await page.locator("#rec-back").click();
  const entry = page.locator("#rec-browse");
  await expect(entry).toBeFocused();
  await expect(entry).toBeInViewport();
  await expect(entry).toContainText("다시 볼 수 있어요");
  await expect(page.locator("#cal-review")).toBeEnabled();
  await expect(entry).toContainText("월간 결산 · 연간 결산", { timeout: 6500 });
  await page.reload();
  await calendar(page);
  await expect(page.locator(".first-return")).toHaveCount(0);
});

for (const first of ["2026", "2026-12"]) {
  test(
    "the other arrival stays named after reading " + first,
    async ({ page }) => {
      await seed(page, 320, "2027-01-04T06:00:00+09:00");
      const year = first.length === 7,
        remaining = year ? "2026" : "2026-12";
      const entrance = page.locator("#rec-browse");
      await page.locator("#rec-" + first).click();
      await page.locator("#rec-back").click();
      await expect(entrance).toContainText("지난 결산은 여기서 다시 볼 수 있어요");
      await expect(entrance).toContainText(
        year ? "새 결산 · 2026년 연간 결산" : "새 결산 · 12월 월간 결산",
      );
      await entrance.click();
      await expect(
        page.locator('.vault-tabs [aria-pressed="true"]'),
      ).toContainText(year ? "연간 결산" : "월간 결산");
      await expect(page.locator(".vault-tabs i")).toHaveCount(1);
      await page.locator("#rec-" + remaining).click();
      await page.locator("#rec-back").click();
      await expect(page.locator(".vault-tabs i")).toHaveCount(0);
      await page.locator(".vault-tabs button").last().click();
      await page.locator("#rec-back").click();
      await expect(page.locator(".first-return")).toHaveCount(0);
      await expect(entrance).toContainText("월간 결산 · 연간 결산");
      await page.reload();
      await calendar(page);
      await entrance.click();
      await expect(
        page.locator('.vault-tabs [aria-pressed="true"]'),
      ).toContainText("연간 결산");
    },
  );
}
test("returning in March still offers last year without empty February", async ({
  page,
}) => {
  await seed(page, 390, "2027-03-01T05:00:00+09:00");
  await expect(page.locator(".rec-entry")).toHaveCount(1);
  await expect(page.locator("#rec-2026")).toBeVisible();
  await page.locator("#rec-2026").click();
  await page.locator("#rec-back").click();
  await expect(page.locator(".rec-entry")).toHaveCount(0);
  await page.locator("#rec-browse").click();
  await page.locator(".vault-tabs button").first().click();
  await expect(page.locator(".vault-year h2")).toHaveText("2026년");
  await expect(page.locator("#rec-2026-12")).toBeVisible();
});

test("empty archive explains the next record boundary without offering open periods", async ({
  page,
}) => {
  await seed(page, 320);
  await page.locator("#rec-browse").click();
  await expect(page.locator(".vault-empty")).toContainText(
    "12월의 실천 기록은",
  );
  await expect(page.locator(".vault-empty")).toContainText("1월 2일 오전 5시");
  await expect(page.locator(".vault-record")).toHaveCount(0);
  await page.locator(".vault-tabs button").last().click();
  await expect(page.locator(".vault-empty")).toContainText(
    "올해의 실천 기록은",
  );
  await expect(page.locator(".vault-record")).toHaveCount(0);
});

test("small light preview saves offline and enlarged archive rows fit both tabs", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  await seed(page, 320, "2027-01-02T05:01:00+09:00", "light");
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(page.locator(".byeolharu")).not.toHaveClass(/dark/);
  await page.getByRole("button", { name: "12월 결산 보기" }).click();
  await page.getByRole("button", { name: "결산 카드 만들기" }).click();
  const save = page.getByRole("button", { name: "이미지 저장" });
  await expect(save).toBeEnabled();
  await page.context().setOffline(true);
  await expect(page.locator(".cal-share")).toContainText("오프라인에서도");
  await expect(save).toBeInViewport({ ratio: 1 });
  const download = page.waitForEvent("download");
  await save.click();
  expect((await download).suggestedFilename()).toContain("2026-12");
  await page.context().setOffline(false);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.locator("#rec-browse").click();
  await page.addStyleTag({ content: "html{font-size: 150% !important}" });
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 640 });
    for (const index of [1, 0]) {
      await page.locator(".vault-tabs button").nth(index).click();
      const row = page.locator(".vault-record").first();
      await expect(row).toBeVisible();
      expect(
        await row.evaluate(
          (el) =>
            el.scrollWidth <= el.clientWidth &&
            document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      if (width === 320)
        await page.screenshot({
          path: info.outputPath("large-" + index + ".png"),
        });
    }
  }
});

test("Dec and the year remain locked while yesterday can still change",async({page})=>{
 await seed(page,320,"2027-01-02T04:59:59+09:00");
 await expect(page.locator(".rec-entry")).toHaveCount(0);
 await page.locator("#review-vault").click();
 await expect(page.locator(".vault-record")).toHaveCount(0);
 await expect(page.locator(".vault-empty")).toContainText("1월 2일 오전 5시");
 await page.locator(".vault-tabs button").last().click();
 await expect(page.locator(".vault-record")).toHaveCount(0);
 await page.clock.setFixedTime(new Date("2027-01-02T05:00:00+09:00"));
 await page.reload();
 await calendar(page);
 await expect(page.locator(".rec-entry")).toHaveCount(2);
});
