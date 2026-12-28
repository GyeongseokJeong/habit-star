import { test, expect, type Page } from "@playwright/test";
import { seedConstellationPoints } from "./fixtures/constellation-points";
import { openHome } from "./fixtures/open-home";
import { readFile } from "node:fs/promises";
test.use({ timezoneId: "Asia/Seoul" });

async function calendar(page:Page) { await page.locator("#home-review").click(); await page.locator("#tab-matrix").click(); }
async function vault(page:Page,annual=false){
  await page.locator("#review-vault").click();
  await page.locator(".vault-tabs button").nth(Number(annual)).click();
}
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
  await vault(page); await page.locator("#rec-2026-12").click();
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

async function backDispatcher() {
  // Run the actual WebView dispatcher against the rendered app.
  const java = await readFile("mobile/native/MainActivity.java.template", "utf8");
  const constant = java.match(/HANDLE_IN_APP_BACK_JS\s*=\s*([\s\S]*?);\s*\n/);
  if (!constant) throw Error("Missing Android back dispatcher");
  return constant[1]
    .split(/\s*\+\s*\n/)
    .map((part) => JSON.parse(part.trim()))
    .join("");
}
test("All store tabs share one underline and empty categories stay selectable without checkout", async ({page}) => {
  await page.setViewportSize({width: 320, height: 740});
  await openHome(page);
  await page.getByRole("button", {name: "별빛 스토어 열기"}).click();
  const store = page.getByRole("dialog", {name: "별빛 스토어"});
  const tabs = store.getByRole("tablist", {name: "스토어 메뉴"});
  const tab = (name: string) => tabs.getByRole("tab", {name, exact: true});
  await expect(tabs.getByRole("tab")).toHaveCount(4);
  const bounds = await tabs.boundingBox();
  for (const name of ["효과", "컬렉션", "테마", "플러스"]) {
    await tab(name).click();
    await expect(tabs.getByRole("tab", {selected: true})).toHaveCount(1);
    await expect(tab(name)).toHaveAttribute("aria-selected", "true");
    await expect(tab(name)).toHaveCSS("box-shadow", /inset/);
    await expect(tab(name)).toHaveCSS("border-radius", "0px");
    expect(await tabs.boundingBox()).toEqual(bounds);
    const panel = store.getByRole("tabpanel", {name, exact: true});
    await expect(panel).toBeVisible();
    if (name === "컬렉션" || name === "테마") {
      await expect(panel.getByRole("status")).toHaveText(name + " 상품을 준비하고 있어요");
      await expect(panel.getByRole("button")).toHaveCount(0);
      await expect(store.locator(".fx-footer, .store-footer, .fx-banner, .store-banner")).toHaveCount(0);
      await expect(store.locator(".in-top button")).toHaveCount(1);
    }
  }
  await tab("플러스").press("ArrowRight");
  await expect(tab("효과")).toBeFocused();
  await tab("효과").press("ArrowLeft");
  await expect(tab("플러스")).toBeFocused();
  await tab("플러스").press("Home");
  await expect(tab("효과")).toBeFocused();
  await tab("효과").press("End");
  await expect(tab("플러스")).toBeFocused();
  await tab("테마").click();
  expect(await page.evaluate(await backDispatcher())).toBe("handled");
  await expect(store).toHaveCount(0);
});

test("Home store previews effects without billing or changing habits and restores focus on Back", async ({page}) => {
  const dispatch = await backDispatcher();
  await page.setViewportSize({ width: 320, height: 740 });
  await openHome(page, "은하 고래");
  const art = await page.locator(".starlit-card .starlit-art").getAttribute("src");
  expect(art).toContain("/whale/home/");
  const open = page.getByRole("button", { name: "별빛 스토어 열기", exact: true });
  await open.focus();
  await open.press("Enter");
  const store = page.getByRole("dialog", { name: "별빛 스토어" });
  await expect(store.getByRole("tab", {name: "효과", selected: true})).toBeVisible();
  const list = store.getByRole("region", { name: "효과 목록" });
  const preview = store.locator(".fx-preview");
  await expect(preview.locator(".fx-banner img")).toHaveAttribute("src", art!);
  await expect(preview.getByRole("button")).toHaveCount(2);
  await expect(store.getByText("효과 강도")).toHaveCount(0);
  await list.getByRole("button", { name: /기본 별빛/ }).click();
  await expect(preview.getByRole("status")).toContainText("사용 중");
  await expect(preview.locator(".fx-sky")).toHaveCount(0);
  await expect(preview.locator(".check-sparkles path")).toHaveCount(3);
  await list.getByRole("button", { name: /유성우/ }).click();
  await expect(preview.getByRole("status")).not.toContainText(/사용 중|보유 중/);
  await expect(preview.locator(".fx-sky")).toHaveAttribute("data-effect", "meteor");
  await expect(preview.locator(".fx-burst")).toHaveAttribute("data-effect", "meteor");
  await store.getByRole("button", { name: "유성우 홈에서 체험" }).click();
  const sheet = page.getByRole("dialog", { name: "유성우 미리보기" });
  await expect(sheet.locator(".fx-home img")).toHaveAttribute("src", art!);
  await expect(sheet.locator(".fx-sky")).toHaveAttribute("data-effect", "meteor");
  await sheet.getByRole("button", { name: "간편", exact: true }).click();
  const water = sheet.getByRole("button", { name: "물 한 잔 마시기 체험" });
  await expect(water).toHaveClass(/fx-compact/);
  await water.click();
  await expect(sheet.getByRole("button", { name: "완료한 습관 1" })).toBeVisible();
  await sheet.getByRole("button", { name: "다시 체험" }).click();
  await expect(water).toHaveAttribute("aria-pressed", "false");
  await expect(sheet.getByRole("button", { name: /구매|적용하기/ })).toHaveCount(0);
  expect(await page.evaluate(dispatch)).toBe("handled");
  await expect(sheet).toHaveCount(0);
  await expect(store).toBeVisible();
  await store.getByRole("tab", { name: "플러스", exact: true }).click();
  await expect(store.locator(".store-buy")).toBeDisabled();
  expect(await page.evaluate(dispatch)).toBe("handled");
  await expect(open).toBeFocused();
  await expect(page.locator("#main .fx-sky, #main .daily-check")).toHaveCount(0);
});

test("Android Back closes Plus information, store, then account independently", async ({page}) => {
  const dispatch = await backDispatcher();
  await openHome(page);
  await page.getByRole("button", {name:"계정 및 데이터 관리"}).click();
  const entry = page.getByRole("button", {name:"별빛 스토어", exact:true});
  await entry.click();
  const store = page.getByRole("dialog", {name:"별빛 스토어", exact:true});
  await expect(store.getByRole("tab", {name:"플러스", selected:true})).toBeVisible();
  await expect(store.getByRole("button", {name:"플러스 출시 준비 중"})).toBeDisabled();
  await store.getByRole("button", {name:"구매 안내", exact:true}).click();
  const sheet = page.getByRole("dialog", {name:"구매 안내", exact:true});
  await expect(sheet).toBeVisible();
  expect(await page.evaluate(dispatch)).toBe("handled");
  await expect(sheet).toHaveCount(0);
  await expect(store).toBeVisible();
  expect(await page.evaluate(dispatch)).toBe("handled");
  await expect(store).toHaveCount(0);
  await expect(entry).toBeVisible();
  expect(await page.evaluate(dispatch)).toBe("handled");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("Android Back returns from recap to archive, then exits to the original home tab", async ({
  page,
}) => {
  const dispatch = await backDispatcher();
  await seed(page, 390, "2027-01-02T05:05:00+09:00");
  await page.getByRole("button", { name: "홈으로 돌아가기" }).click();
  const morning = page.locator("#tab-morning");
  await morning.click();
  const home = page.locator("#home-review");
  for (const annual of [false, true]) {
    await home.click();
    await vault(page, annual);
    const row = page.locator(annual ? "#rec-2026" : "#rec-2026-12");
    await row.click();
    await expect(page.locator(".rec-hero")).toBeVisible();
    expect(await page.evaluate(dispatch)).toBe("handled");
    await expect(row).toBeFocused();
    expect(await page.evaluate(dispatch)).toBe("handled");
    await expect(home).toBeFocused();
    await expect(morning).toHaveAttribute("aria-selected", "true");
  }
});

test("Android Back dismisses only the enlarged recap and restores the preview", async ({
  page,
}) => {
  const dispatch = await backDispatcher();
  await seed(page, 320, "2027-01-02T05:01:00+09:00");
  await vault(page); await page.locator("#rec-2026-12").click();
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
  await vault(page); await page.locator("#rec-2026-12").click();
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
  await vault(page); const month=page.locator("#rec-2026-12");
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
  const records = page.getByRole("button", { name: /습관별 기록/ });
  await records.click();
  const list = page.getByRole("dialog", { name: "습관별 기록" });
  await expect(list).toContainText("실천 기록");
  await expect(list).toContainText("물 마시기");
  await expect(list.getByRole("listitem").getByRole("button")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(records).toBeFocused();
  await back.click();
  await expect(page.locator(".rec-chart")).toBeVisible();
  await back.click();
  await expect(page.locator(".rec-art")).toContainText("12월의 별빛");
  await back.click();
  await expect(month).toBeFocused();
  await page.reload(); await calendar(page);await vault(page);
  await expect(month).toBeVisible();await expect(page.locator("#rec-2026-11")).toHaveCount(0);
});

test("all annual month controls keep 44px targets on mobile", async ({
  page,
}, info) => {
  await seed(page, 320, "2027-01-02T09:00:00+09:00");
  await seedConstellationPoints(page, 12, "whale");
  await calendar(page);await vault(page,true);await page.locator("#rec-2026").click();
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
  await calendar(page);await vault(page,true);await page.locator("#rec-2026").click();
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
  await calendar(page);await vault(page,true);await page.locator("#rec-2026").click();
  const metrics = await page.locator(".rec-metrics").innerText();
  await expect(page.locator(".rec-collections")).toHaveCount(0);
  await expect(page.locator(".rec-art")).toContainText("별빛 사슴");
  expect(await page.locator(".rec-metrics").innerText()).toBe(metrics);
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
  await vault(page); await page.locator("#rec-2026-12").click();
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

test("archive is reachable only via its tab and returns focus to home", async ({
  page,
}) => {
  await seed(page, 320, "2027-01-02T05:05:00+09:00");
  await expect(page.locator("#rec-browse")).toHaveCount(0);
  await expect(page.locator(".rec-entry")).toHaveCount(0);
  await page.locator("#review-vault").click();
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
  await expect(page.locator("#home-review")).toBeFocused();
});

test("monthly milestones and annual representatives keep image-free lists", async ({
  page,
}, info) => {
  await seed(page, 360, "2027-01-03T06:00:00+09:00");
  await seedConstellationPoints(page, 200);
  await calendar(page);
  await page.locator("#review-vault").click();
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

for(const annual of [true,false]){
 test("archive badges stay independent and remember last tab "+annual,async({page})=>{
  await seed(page,320,"2027-01-02T06:00:00+09:00");
  await vault(page,annual);
  await expect(page.locator(".vault-tabs i")).toHaveCount(2);
  for(const year of [annual,!annual]){
   await page.locator(".vault-tabs button").nth(Number(year)).click();
   await page.locator(year?"#rec-2026":"#rec-2026-12").click();
   const help = page.getByRole("button", { name: "결산 도움말" });
   const hero = page.locator(".rec-hero");
   const before = await hero.boundingBox();
   await help.click();
   const sheet = page.getByRole("dialog", {name: year ? "연간 결산 안내" : "월간 결산 안내"});
   await expect(sheet).toContainText("처음 보관한 기록을 기준으로 만든 결산이에요.");
   await expect(sheet).toContainText("이후 변경된 기록은 달력에서 확인할 수 있어요.");
   await expect(sheet).not.toContainText("Asia/Seoul");
   expect(await hero.boundingBox()).toEqual(before);
   await expect(sheet.getByRole("button", {name:"닫기"})).toBeFocused();
   if (year) await page.keyboard.press("Escape");
   else await sheet.locator(".modal-top button:last-child").click();
   await expect(sheet).toHaveCount(0);
   await expect(help).toBeFocused();
   await page.locator("#rec-back").click();
   await expect(page.locator(".vault-tabs i")).toHaveCount(year===annual?1:0);
  }
  await page.reload();await calendar(page);await page.locator("#review-vault").click();
  await expect(page.locator(".vault-tabs button").nth(Number(!annual))).toHaveAttribute("aria-pressed","true");
 });
}
test("returning in March still offers last year without empty February", async ({
  page,
}) => {
  await seed(page, 390, "2027-03-01T05:00:00+09:00");
  await vault(page,true);
  await expect(page.locator("#rec-2026")).toBeVisible();
  await page.locator("#rec-2026").click();
  await page.locator("#rec-back").click();
  await expect(page.locator(".rec-entry")).toHaveCount(0);
  await page.locator("#review-vault").click();
  await page.locator(".vault-tabs button").first().click();
  await expect(page.locator(".vault-year h2")).toHaveText("2026년");
  await expect(page.locator("#rec-2026-12")).toBeVisible();
});

test("empty archive explains the next record boundary without offering open periods", async ({
  page,
}) => {
  await seed(page, 320);
  await page.locator("#review-vault").click();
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
  expect(await page.evaluate(await backDispatcher())).toBe("handled");
  await expect(page.locator("#home-review")).toBeFocused();
});

test("small light preview saves offline and enlarged archive rows fit both tabs", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  await seed(page, 320, "2027-01-02T05:01:00+09:00", "light");
  await page.setViewportSize({ width: 320, height: 640 });
  await expect(page.locator(".byeolharu")).not.toHaveClass(/dark/);
  await vault(page); await page.locator("#rec-2026-12").click();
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
  await page.locator("#review-vault").click();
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
 await vault(page);await expect(page.locator("#rec-2026-12")).toBeVisible();await vault(page,true);await expect(page.locator("#rec-2026")).toBeVisible();
});
// Keep the guest's real sealed art and navigation. Vary only the saved report
// in this isolated browser context, independently of live habit definitions.
async function openSavedReport(page: Page, size: number, annual: boolean) {
  await page.evaluate(async (size) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("byeolharu-v2");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    try {
      const tx = db.transaction("scopes", "readwrite");
      const store = tx.objectStore("scopes");
      const req = store.get("guest");
      req.onsuccess = () => {
        const state = req.result;
        const rows = Array.from({ length: size }, (_, i) => {
          const limit = i === 0 || (size === 60 && i > 57);
          const days = i === 0 ? 17 : i === 1 ? 14 : i === 2 ? 7 : 1;
          return {
            id: "saved-" + i,
            title: limit
              ? "줄이기 " + i
              : i === 1
                ? "매일 아침 물 마시기와 아주 긴 이름의 습관"
                : "걷기 " + i,
            kind: limit ? "limit" : i === 2 ? "goal" : "daily",
            icon: limit ? "☕" : "🌱",
            days,
            count: days + Number(i === 0 || i === 2),
          };
        });
        for (const period of ["2026-12", "2026"]) {
          const report = state.recapV1.reports[period];
          Object.assign(report, {
            baseline: false,
            days: 16,
            rows,
            total: rows.reduce(
              (sum, row) => sum + (row.kind === "limit" ? 0 : row.count),
              0,
            ),
          });
          if (!size) Object.assign(report, { days: 0, points: 0, items: [] });
          if (report.months) report.months[11].total = report.total;
        }
        store.put(state, "guest");
      };
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }, size);
  await page.reload();
  await calendar(page);
  await vault(page, annual);
  await page.locator(annual ? "#rec-2026" : "#rec-2026-12").click();
}

for (const size of [3, 8, 9, 10, 30, 60]) {
  test("M1.1 sealed recap · " + size + " habits", async ({ page }, info) => {
    const annual = size === 8 || size === 30;
    const width = size === 9 ? 320 : size === 30 ? 430 : 390;
    await seed(
      page,
      width,
      "2027-01-02T05:01:00+09:00",
      size === 9 || size === 30 ? "light" : "dark",
    );
    await openSavedReport(page, size, annual);
    if (size === 9)
      await page.addStyleTag({ content: "html {font-size:22px!important}" });
    const more = page.getByRole("button", { name: /습관별 기록/ });
    const help = page.getByRole("button", { name: "결산 도움말" });
    const dialog = page.getByRole("dialog");
    const close = dialog.getByRole("button", { name: "닫기" });
    const search = dialog.getByRole("searchbox");
    const status = dialog.getByRole("status");
    const androidBack = await backDispatcher();
    await expect(page.locator(".rec-highlights")).toContainText(
      "가장 꾸준했던 습관",
    );
    await expect(page.locator(".rec-highlights")).toContainText("매일 아침");
    await expect(page.locator(".rec-metrics")).toContainText(
      (size === 60 ? 77 : 22 + size - 3) + "회",
    );
    await help.click();
    await expect(dialog).toContainText(
      annual
        ? "매년 1월 2일 오전 5시에 지난해 결산이 완성돼요."
        : "매월 2일 오전 5시에 지난달 결산이 완성돼요.",
    );
    await page.screenshot({ path: info.outputPath("help.png") });
    expect(await page.evaluate(androidBack)).toBe("handled");
    await expect(help).toBeFocused();
    await more.click();
    await expect(close).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(dialog.getByRole("region")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(close).toBeFocused();
    await expect(status).toHaveText(size + "개");
    await expect(dialog.getByRole("listitem")).toHaveCount(size);
    await expect(dialog).toContainText("7일 · 8회");
    await expect(dialog).toContainText("총 실천에서 제외");
    await expect(dialog).toContainText("17일 발생 · 18회");
    await expect(search).toHaveCount(Number(size >= 9));
    expect(
      await dialog.evaluate(
        (d) =>
          d.matches(":modal") &&
          d.scrollWidth <= d.clientWidth &&
          d.getBoundingClientRect().height <= innerHeight * 0.88 + 1,
      ),
    ).toBe(true);
    expect(
      await page.evaluate(
        () => getComputedStyle(document.documentElement).overflow,
      ),
    ).toBe("hidden");
    await page.screenshot({ path: info.outputPath("records.png") });
    if (size === 3) {
      expect((await dialog.boundingBox())!.height).toBeLessThan(550);
      const grip = await dialog.locator(".rec-grip").boundingBox();
      await page.mouse.move(width / 2, grip!.y + 9);
      await page.mouse.down();
      await page.mouse.move(width / 2, grip!.y + 90);
      await page.mouse.up();
    } else if (size === 8) {
      await page.mouse.click(12, 16);
    } else {
      await page.keyboard.press("Tab");
      await expect(search).toBeFocused();
      const list = dialog.getByRole("region");
      await list.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      if (size === 60) {
        await page.setViewportSize({ width, height: 410 });
        await expect
          .poll(async () => (await dialog.boundingBox())!.height)
          .toBeLessThan(362);
        await page.setViewportSize({ width, height: 840 });
        await expect
          .poll(async () => (await dialog.boundingBox())!.height)
          .toBeGreaterThan(700);
      }
      await search.fill("  줄이기 ");
      const count = size === 60 ? 3 : 1;
      await expect(status).toHaveText(count + "/" + size + "개");
      await expect(dialog.getByRole("listitem")).toHaveCount(count);
      await expect(
        dialog.getByRole("heading", { name: /실천 기록/ }),
      ).toHaveCount(0);
      await expect(list).toHaveJSProperty("scrollTop", 0);
      await page.screenshot({ path: info.outputPath("limits.png") });
      await search.fill("없는 습관");
      await expect(status).toHaveText("0/" + size + "개");
      await dialog.getByRole("button", { name: "전체 보기" }).click();
      await expect(search).toBeFocused();
      await expect(search).toHaveValue("");
      await expect(status).toHaveText(size + "개");
      await search.fill("아침");
      expect(await page.evaluate(androidBack)).toBe("handled");
    }
    await expect(dialog).toHaveCount(0);
    await expect(more).toBeFocused();
    await more.click();
    await expect(status).toHaveText(size + "개");
    await close.click();
    await expect(more).toBeFocused();
  });
}

test("M1.1 empty saved report leads back to the archive", async ({ page }) => {
  await seed(page, 360, "2027-01-02T05:01:00+09:00");
  await openSavedReport(page, 0, false);
  await expect(page.getByText("12월에는 실천 기록이 없어요.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "결산 카드 만들기" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "보관함 보기" }).click();
  await expect(page.locator("#rec-2026-12")).toBeVisible();
  await expect(page.locator("#rec-back")).toBeFocused();
});
