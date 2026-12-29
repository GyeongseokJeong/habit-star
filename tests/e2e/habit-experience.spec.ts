import { backHome, openRecord } from "./fixtures/detail";
import { previousInstall } from "./fixtures/previous-install";
import { openHome } from "./fixtures/open-home";
import { expect, test } from "@playwright/test";

const templates = [
  { title: "물 마시기", icon: "💧", group: "언제든" },
  { title: "가벼운 운동", icon: "🏃", group: "언제든" },
  { title: "10분 산책", icon: "🚶", group: "언제든" },
  { title: "집중 25분", icon: "💻", group: "언제든" },
  { title: "독서 20분", icon: "📚", group: "언제든" },
  { title: "하루 기록하기", icon: "✍️", group: "저녁" },
];

for (const width of [320, 361, 390, 430]) {
  test(`templates stay editable and compact at ${width}px`, async ({
    page,
  }) => {
    // This test switches to weekdays-only. Keep it on a Thursday so
    // the new habit is scheduled and visible regardless of the runner date.
    await page.clock.install({ time: new Date("2026-11-19T12:00:00Z") });
    await page.setViewportSize({ width, height: 740 });
    await openHome(page);
    await expect(
      page.getByRole("button", { name: "새 습관 추가", exact: true }),
    ).toBeEnabled();
    await page
      .getByRole("button", { name: "새 습관 추가", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "나를 위한 새로운 습관" });
    const name = dialog.getByPlaceholder("예: 하루 10분 책 읽기");
    const options = dialog.getByRole("button", { name: / 템플릿$/ });
    await expect(options).toHaveText(["📚독서 20분", "💧물 마시기", "🚶10분 산책"]);
    await dialog.getByRole("button", { name: "더 많은 템플릿 보기" }).click();
    await expect(options).toHaveCount(20);
    for (const title of ["스트레칭", "일찍 잠들기"]) {
      await dialog.getByRole("button", { name: title + " 템플릿", exact: true }).click();
      await expect(name).toHaveValue(title);
      await dialog.getByRole("button", { name:"더 많은 템플릿 보기" }).click();
    }
    await dialog.getByRole("group", { name: "추천 템플릿" }).getByRole("button", { name: "접기" }).click();
    await expect(options).toHaveCount(3);
    await dialog.getByRole("button", { name: "더 많은 템플릿 보기" }).click();
    for (const template of templates) {
      const option = dialog.getByRole("button", {
        name: `${template.title} 템플릿`,
      });
      await option.click();
      await expect(dialog.locator(".template-categories")).toHaveCount(0);
      await dialog.getByRole("button", {name:"더 많은 템플릿 보기"}).click();
      await expect(option).toHaveAttribute("aria-pressed", "true");
      await expect(name).toHaveValue(template.title);
      await expect(
        dialog.getByRole("button", { name: `${template.icon} 아이콘` }),
      ).toHaveAttribute("aria-pressed", "true");
      await expect(
        dialog.getByRole("button", { name: template.group, exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
      await expect(
        dialog.getByRole("button", { name: "매일", exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
    }
    await expect(
      page.getByRole("heading", { name: "하루 기록하기", exact: true }),
    ).toHaveCount(0);
    await name.fill("나만의 하루 기록");
    await dialog.getByRole("button", { name: "낮", exact: true }).click();
    await dialog.getByRole("button", { name: "평일", exact: true }).click();
    await dialog.getByLabel("예정 시간").fill("13:30");
    await expect(dialog.getByRole("switch", { name: "루틴 알림" })).toHaveCount(0);
    await expect(
      dialog.getByRole("button", { name: "하루 기록하기 템플릿" }),
    ).toHaveAttribute("aria-pressed", "false");
    await dialog.getByRole("button", { name: "저녁", exact: true }).click();
    await expect(
      dialog.getByRole("button", { name: "하루 기록하기 템플릿" }),
    ).toHaveAttribute("aria-pressed", "false");
    await dialog.getByRole("button", { name: "낮", exact: true }).click();
    expect(
      await dialog.evaluate(
        (element) => element.scrollWidth <= element.clientWidth,
      ),
    ).toBe(true);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await dialog.getByRole("button", { name: "새 습관 추가하기" }).click();
    await page.getByRole("button", { name: /^나만의 하루 기록, .*기록 상세 열기$/ }).click();
    await page.getByRole("button", { name: "습관 설정", exact: true }).click();
    const edit = page.getByRole("dialog", { name: "습관 수정하기" });
    await expect(edit.getByRole("button", { name: /템플릿/ })).toHaveCount(0);
    await expect(edit.getByPlaceholder("예: 하루 10분 책 읽기")).toHaveValue(
      "나만의 하루 기록",
    );
    await expect(
      edit.getByRole("button", { name: "평일", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(edit.getByRole("switch", { name: "루틴 알림" })).toHaveCount(0);
    await edit.getByRole("button", { name: "매일", exact: true }).click();
    await edit.getByRole("button", { name: "수정 완료" }).click();
    await expect(edit).not.toBeVisible();
    await page.reload();
    await page.getByRole("tab", { name: "전체", exact: true }).click();
    await page.getByRole("button", { name: /^나만의 하루 기록, .*기록 상세 열기$/ }).click();
    await page.getByRole("button", { name: "습관 설정", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "매일", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
  });
}

test("templates are keyboard accessible in dark mode", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await openHome(page);
  // The mode stored on the device is restored asynchronously. Do not click
  // before hydration finishes, or a late restore can revert the dark toggle.
  await expect(page.locator("html")).toHaveAttribute("data-byeolharu-theme", /^(light|dark)$/);
  const dark = page.getByRole("button", { name: "다크 모드로 전환" });
  await expect(dark).toBeEnabled();
  await dark.click();
  await expect(page.locator(".byeolharu")).toHaveClass(/\bdark\b/);
  await expect(page.locator("html")).toHaveAttribute("data-byeolharu-theme", "dark");
  await page.getByRole("button", { name: "새 습관 추가" }).click();
  const template = page.getByRole("button", { name: "독서 20분 템플릿" });
  await template.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(template).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Space");
  await expect(template).toHaveAttribute("aria-pressed", "true");
  await expect(template).toHaveCSS("background-color", "rgb(105, 90, 133)");
  await expect(page.getByRole("switch", { name: "루틴 알림" })).toHaveCount(0);
});

test("settings and reflection preserve each other's fields offline", async ({
  page,
  context,
}) => {
  // The edited habit becomes weekdays-only; keep this test independent
  // of weekends, holidays, and the machine's wall-clock date.
  await page.clock.install({ time: new Date("2026-11-19T12:00:00Z") });
  await page.setViewportSize({ width: 320, height: 740 });
  await openHome(page);
  await expect(
    page.getByRole("button", { name: "새 습관 추가", exact: true }),
  ).toBeEnabled();
  await context.setOffline(true);
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  const create = page.getByRole("dialog", { name: "나를 위한 새로운 습관" });
  await create.getByPlaceholder("예: 하루 10분 책 읽기").fill("분리 기록");
  await create.getByRole("button",{name:"아침",exact:true}).click();
  await create.getByLabel("예정 시간").fill("08:00");
  await create.getByRole("button", { name: "새 습관 추가하기" }).click();
  const card = page
    .locator(".habit-card")
    .filter({ has: page.getByRole("heading", { name: "분리 기록" }) });
  await card.locator(".daily-check").click();
  await expect(
    card.locator(".daily-check"),
  ).toHaveAttribute("aria-pressed", "true");
  await page.locator(".normal-done-toggle").click();
  await card.getByRole("heading", { name: "분리 기록" }).click();
  let detail = await openRecord(page);
  await expect(detail.getByLabel("예정 시간")).toHaveCount(0);
  await expect(detail.getByRole("switch", { name: "루틴 알림" })).toHaveCount(
    0,
  );
  await expect(detail.locator(".star-tray")).toHaveCount(0);
  await detail
    .getByRole("textbox", { name: "메모 (선택)" })
    .fill("오늘의 뿌듯함");
  await detail.getByRole("button", { name: "뿌듯함" }).click();
  await expect(
    detail.getByRole("textbox", { name: "메모 (선택)" }),
  ).toHaveValue("오늘의 뿌듯함");
  await page.getByRole("button", {name:"수정 완료",exact:true}).click();
  await backHome(page);
  await expect(card.locator(".daily-check")).toHaveAttribute("aria-pressed","true");
  await card.getByRole("button", { name: /^분리 기록, .*기록 상세 열기$/ }).click();
  await page.getByRole("button", { name: "습관 설정", exact: true }).click();
  let edit = page.getByRole("dialog", { name: "습관 수정하기" });
  await expect(edit.getByText("오늘의 별점")).toHaveCount(0);
  await expect(edit.getByText("짧은 기록")).toHaveCount(0);
  await edit.getByPlaceholder("예: 하루 10분 책 읽기").fill("분리 기록 수정");
  await edit.getByRole("button", { name: "🌱 아이콘" }).click();
  await edit.getByRole("button", { name: "낮", exact: true }).click();
  await edit.getByRole("button", { name: "평일", exact: true }).click();
  await edit.getByLabel("예정 시간").fill("13:30");
  await expect(edit.getByRole("switch", { name: "루틴 알림" })).toHaveCount(0);
  await edit.getByRole("button", { name: "수정 완료" }).click();
  const updated = page
    .locator(".habit-card")
    .filter({ has: page.getByRole("heading", { name: "분리 기록 수정" }) });
  await expect(updated.locator(".daily-check")).toHaveAttribute("aria-pressed","true");
  await expect(updated).toContainText("오늘의 뿌듯함");
  await updated.getByRole("heading", { name: "분리 기록 수정" }).click();
  detail = await openRecord(page);
  await expect(
    detail.getByRole("textbox", { name: "메모 (선택)" }),
  ).toHaveValue("오늘의 뿌듯함");
  await detail
    .getByRole("textbox", { name: "메모 (선택)" })
    .fill("오늘의 뿌듯함 수정");
  await expect(detail.getByRole("button", { name: /상세 [1-5]점/ })).toHaveCount(0);
  await page.getByRole("button", {name:"수정 완료",exact:true}).click();
  await backHome(page);
  await expect(updated.locator(".home-rating")).toHaveCount(0);
  await expect(updated.locator(".daily-check")).toHaveAttribute("aria-pressed","true");
  await updated.locator(".card-content").click();
  await openRecord(page);
  await expect(detail.locator(".star.filled")).toHaveCount(0);
  await detail.getByRole("button",{name:"닫기"}).click();

  await context.setOffline(false);
  await page.reload();
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await page.locator(".normal-done-toggle").click();
  const persisted = page
    .locator(".habit-card")
    .filter({ has: page.getByRole("heading", { name: "분리 기록 수정" }) });
  await expect(persisted).toContainText("오늘의 뿌듯함 수정");
  await expect(persisted).toContainText("13:30");
  await expect(persisted.locator(".daily-check")).toHaveAttribute("aria-pressed","true");
  await persisted.getByRole("button", { name: /^분리 기록 수정, .*기록 상세 열기$/ }).click();
  await page.getByRole("button", { name: "습관 설정", exact: true }).click();
  edit = page.getByRole("dialog", { name: "습관 수정하기" });
  await expect(edit.getByRole("switch", { name: "루틴 알림" })).toHaveCount(0);
  await expect(
    edit.getByRole("button", { name: "평일", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(edit.getByRole("button", { name: "🌱 아이콘" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    edit.getByRole("button", { name: "낮", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(edit.getByLabel("예정 시간")).toHaveValue("13:30");
});

test("direct entry remains available without selecting a template", async ({
  page,
}) => {
  await openHome(page);
  await page.getByRole("button", { name: "새 습관 추가" }).click();
  await page.getByPlaceholder("예: 하루 10분 책 읽기").fill("직접 만든 습관");
  await page.getByRole("button", { name: "새 습관 추가하기" }).click();
  await expect(
    page.getByRole("heading", { name: "직접 만든 습관" }),
  ).toBeVisible();
});

test("rapid memo keywords update immediately, keep the card steady, and persist the last value offline", async ({
  page,
  context,
}) => {
  await previousInstall(page);
  // The two completions can be in different time groups after startup.
  const all = page.getByRole("tab", { name: "전체", exact: true });
  await all.click();
  await expect(
    page.getByRole("button", { name: "새 습관 추가", exact: true }),
  ).toBeEnabled();
  const title = "연속 입력 습관";
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  await page.getByPlaceholder("예: 하루 10분 책 읽기").fill(title);
  await page.getByRole("button", { name: "새 습관 추가하기" }).click();
  const card = page
    .locator(".habit-card")
    .filter({ has: page.getByRole("heading", { name: title }) });
  await expect(card).toBeVisible();
  const completion = page.locator(".completion-metric .metric-value");
  const initialCompletion = await completion.innerText();
  const beforeIndex = await card.evaluate((element) =>
    Array.from(element.parentElement!.children).indexOf(element),
  );
  await context.setOffline(true);
  await card.locator(".card-content").click();
  await backHome(page);
  expect(await card.evaluate(el => Array.from(el.parentElement!.children).indexOf(el))).toBe(beforeIndex);
  await card.locator(".card-content").click();
  const detail = await openRecord(page);
  const keyword = detail.locator(".record-chips [aria-pressed]");
  await detail.getByRole("button", {name:"더보기"}).click();
  for (let i = 0; i < 5; i++) {
    await keyword.nth(i).click();
    await expect(keyword.nth(i)).toHaveAttribute("aria-pressed", "true");
  }
  await keyword.last().click();
  await expect(detail.getByRole("textbox")).toHaveValue("");
  await expect(detail.locator(".record-chips [aria-pressed=true]")).toHaveCount(4);
  await detail.getByRole("button",{name:"실천 완료",exact:true}).click();
  await detail.getByRole("button",{name:"실천 완료하기",exact:true}).click();
  await backHome(page);
  await expect(completion).not.toHaveText(initialCompletion);
  // Completed cards now leave the pending grid and move into a collapsed group.
  await expect(page.locator(".normal-done-toggle")).toBeVisible();
  await expect(card).toHaveCount(0);
  await expect(page.getByText(/기록 완료!|별점 기록을 취소했어요/)).toHaveCount(
    0,
  );
  await context.setOffline(false);
  await page.reload();
  await all.click();
  await page.locator(".normal-done-toggle").click();
  await expect(card).toContainText("몰입도 100%");
  await expect(card).not.toContainText("피로 극복");
  await card.locator(".card-content").click();
  await openRecord(page);
  const selected = detail.locator(".record-chips [aria-pressed=true]");
  await expect(selected).toHaveCount(4);
  for (let i = 0; i < 4; i++) await selected.first().click();
  await detail.getByRole("button",{name:"메모 삭제",exact:true}).click();
  await backHome(page);
  await expect(card.locator(".card-content p")).toHaveCount(0);
  await expect(card.locator(".daily-check")).toHaveAttribute("aria-pressed","true");
  await page.reload();
  await all.click();
  await page.locator(".normal-done-toggle").click();
  await card.locator(".card-content").click();
  await openRecord(page);
  await expect(detail.getByRole("textbox")).toHaveValue("");
  await expect(selected).toHaveCount(0);
});

test.describe("mobile touch keywords", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  });

  test("toggling a keyword preserves the original memo and completion", async ({ page }) => {
    await previousInstall(page);
    await page.getByRole("tab", { name: "전체", exact: true }).click();
    await page.getByRole("button", { name: "완료한 습관 1개", exact: true }).click();
    const card = page.locator(".habit-card").filter({
      has: page.getByRole("heading", { name: "미온수 한 잔 & 영양제" }),
    });
    await card.locator(".card-content").tap();
    await openRecord(page);
    const chip = page.getByRole("button", { name: /뿌듯함/ });
    const memo = page.getByRole("dialog").getByRole("textbox");
    const original = await memo.inputValue();
    await chip.tap();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await chip.tap();
    await expect(chip).toHaveAttribute("aria-pressed", "false");
    await expect(memo).toHaveValue(original);
    await expect(page.locator(".record-save button")).toBeDisabled();
    await page.getByRole("button",{name:"닫기",exact:true}).tap();
    await backHome(page);
    await expect(card.locator(".daily-check")).toHaveAttribute("aria-pressed","true");
    await expect(card).not.toHaveAttribute("data-rating");
  });
});

test("keyboard keyword focus and activation stay accessible", async ({ page }) => {
  await previousInstall(page);
  // Wait for the hydrated guest snapshot and initial time-based tab selection.
  // Otherwise startup effects can move the completed card out of the active tab
  // after focus, making subsequent accessibility assertions lose their target.
  // Either an unfinished card or the collapsed toggle proves the guest habits are hydrated.
  await expect(page.locator(".habit-card:visible, .normal-done-toggle:visible").first()).toBeVisible();
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await page.getByRole("button", { name: "완료한 습관 1개", exact: true }).click();
  await page.getByRole("heading",{name:"미온수 한 잔 & 영양제"}).click();
  await openRecord(page);
  const chip = page.getByRole("button", { name: /뿌듯함/ });
  await chip.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(chip).toBeFocused();
  await expect(chip).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Space");
  await expect(chip).toHaveAttribute("aria-pressed", "true");
});

test("guest storage failure on home clears only after a successful detail retry", async ({ page }) => {
  await previousInstall(page);
  // Resolve the initial guest snapshot and time-based tab before manual navigation.
  // Otherwise an async startup tab selection can hide the target card mid-test.
  // Either an unfinished card or the collapsed toggle proves the guest habits are hydrated.
  await expect(page.locator(".habit-card:visible, .normal-done-toggle:visible").first()).toBeVisible();
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await page.getByRole("button", { name: "완료한 습관 1개", exact: true }).click();
  const readyCard = page.locator(".habit-card").filter({
    has: page.getByRole("heading", { name: "미온수 한 잔 & 영양제" }),
  });
  await expect(readyCard.locator(".daily-check")).toBeVisible();

  // Fail the home uncheck and first detail save, leaving startup writes intact.
  await page.evaluate(() => {
    const originalPut = IDBObjectStore.prototype.put;
    let failedHome = false;
    Object.defineProperty(IDBObjectStore.prototype, "put", {
      configurable: true,
      value: function (...args: Parameters<IDBObjectStore["put"]>) {
        const state = args[0] as {
          entities?: Record<string, {
            kind?: string;
            data?: { title?: string; memo?: string; completed?: boolean };
          }>;
        } | undefined;
        const entry = Object.values(state?.entities ?? {}).find(
          (row) => row.kind === "habit_entries" && row.data?.title === "미온수 한 잔 & 영양제",
        )?.data;
        if (this.name === "scopes" && entry &&
            (failedHome ? entry.memo === "다시 저장한 메모" : entry.completed === false)) {
          if (failedHome) {
            Object.defineProperty(IDBObjectStore.prototype, "put", {
              configurable: true, writable: true, value: originalPut,
            });
          }
          failedHome = true;
          throw new DOMException("Simulated quota failure", "QuotaExceededError");
        }
        return Reflect.apply(originalPut, this, args);
      },
    });
  });

  const warning = page.locator('.sync-notice[role="alert"]');
  await readyCard.locator(".daily-check").click();
  await expect(warning).toContainText("기록 저장을 확인해 주세요");
  await expect(readyCard.locator(".daily-check")).toHaveAttribute("aria-pressed", "true");
  await readyCard.locator(".card-content").click();
  const record = await openRecord(page);
  const input = record.getByRole("textbox");
  await input.fill("다시 저장한 메모");
  const save = record.getByRole("button",{name:"수정 완료",exact:true});
  await save.click();
  await expect(record.locator('.record-save [role="alert"]')).toContainText("저장하지 못했어요");
  await expect(input).toHaveValue("다시 저장한 메모");
  await expect(warning).toContainText("기록 저장을 확인해 주세요");
  await save.click();
  await backHome(page);

  await expect(page.locator(".sync-notice")).toHaveCount(0);

  // Confirm persistence, not only the optimistic update.
  await expect.poll(async () => {
    return page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("byeolharu-v2");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const request = db.transaction("scopes", "readonly").objectStore("scopes").get("guest");
        const state = await new Promise<{ entities: Record<string, { kind: string; data: { title?: string; memo?: string } }> }>((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        return Object.values(state.entities)
          .filter((entry) => entry.kind === "habit_entries")
          .find((entry) => entry.data.title === "미온수 한 잔 & 영양제")?.data.memo;
      } finally {
        db.close();
      }
    });
  }).toBe("다시 저장한 메모");
  await page.reload();
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await page.getByRole("button", { name: "완료한 습관 1개", exact: true }).click();
  await page.getByRole("heading",{name:"미온수 한 잔 & 영양제"}).click();
  await expect((await openRecord(page)).getByRole("textbox")).toHaveValue("다시 저장한 메모");
  await expect(page.locator(".sync-notice")).toHaveCount(0);
});

test("the scheduled time stays aligned with the selected routine period", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await openHome(page);
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  const editor=page.getByRole("dialog", { name: "나를 위한 새로운 습관" });
  const time=editor.getByLabel("예정 시간");
  // Optional time only appears for a named period.
  await expect(time).toHaveCount(0);
  await editor.getByRole("button", { name: "저녁", exact: true }).click();
  await expect(time).toHaveValue("");

  // Choosing a clock time switches to its true period, including the night wrap.
  await time.fill("16:48");
  await expect(editor.getByRole("button", { name: "낮", exact: true })).toHaveAttribute("aria-pressed","true");
  await editor.getByRole("button", { name: "저녁", exact: true }).click();
  await expect(time).toHaveValue("21:00");
  await time.fill("02:30");
  await expect(editor.getByRole("button", { name: "저녁", exact: true })).toHaveAttribute("aria-pressed","true");

  // Focus remains visible but contained inside the picker border.
  await time.focus();
  await expect(time).toHaveCSS("outline-offset","-2px");
  await expect(time).toHaveCSS("min-height","48px");
});

test("habit deletion uses a separate confirmation that preserves the editor on cancel", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-19T12:00:00Z") });
  await page.setViewportSize({ width: 390, height: 740 });
  await openHome(page);
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "나를 위한 새로운 습관" });
  await editor.getByPlaceholder("예: 하루 10분 책 읽기").fill("삭제 테스트 습관");
  await editor.getByRole("button", { name: "새 습관 추가하기" }).click();
  await page.getByRole("button", { name: /^삭제 테스트 습관, .*기록 상세 열기$/ }).click();
  await page.getByRole("button", { name: "습관 설정", exact: true }).click();

  const edit = page.getByRole("dialog", { name: "습관 수정하기" });
  const originalName = edit.getByPlaceholder("예: 하루 10분 책 읽기");
  await expect(originalName).toHaveValue("삭제 테스트 습관");
  await edit.getByRole("button", { name: "이 습관 삭제하기" }).click();

  const confirmation = page.getByRole("dialog", { name: "이 습관을 삭제할까요?" });
  await expect(confirmation).toBeVisible();
  await expect(edit).toBeVisible();
  const before = await edit.evaluate(element => {
    const field = element.querySelector<HTMLInputElement>('input[placeholder="예: 하루 10분 책 읽기"]');
    return { top: element.getBoundingClientRect().top, name: field?.value };
  });
  await confirmation.getByRole("button", { name: "유지하기" }).click();
  await expect(confirmation).not.toBeVisible();
  await expect(originalName).toHaveValue(before.name ?? "");
  await edit.getByRole("button", { name: "이 습관 삭제하기" }).click();
  await page.keyboard.press("Escape");
  await expect(confirmation).not.toBeVisible();
  await expect(edit).toBeVisible();
  await edit.getByRole("button", { name: "이 습관 삭제하기" }).click();
  await confirmation.getByRole("button", { name: "삭제하기" }).click();
  await expect(edit).not.toBeVisible();
  await expect(page.getByRole("button", { name: /^삭제 테스트 습관, .*기록 상세 열기$/ })).toHaveCount(0);
});

test("editing keeps uncommon icon visible without expanding the entire icon palette", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-11-19T12:00:00Z") });
  await page.setViewportSize({ width: 390, height: 740 });
  await openHome(page);
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  const create = page.getByRole("dialog", { name: "나를 위한 새로운 습관" });
  await create.getByPlaceholder("예: 하루 10분 책 읽기").fill("나의 명상");
  await create.getByRole("button", { name: "아이콘 더 보기" }).click();
  await create.getByRole("button", { name: "🙏 아이콘" }).click();
  await create.getByRole("button", { name: "새 습관 추가하기" }).click();

  await page.getByRole("button", { name: /^나의 명상, .*기록 상세 열기$/ }).click();
  await page.getByRole("button", { name: "습관 설정", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "습관 수정하기" });
  const icons = edit.locator(".habit-editor-icons .emoji-picker button");
  await expect(icons).toHaveCount(6);
  await expect(edit.getByRole("button", { name: "🙏 아이콘" })).toHaveAttribute("aria-pressed", "true");
  await expect(edit.getByRole("button", { name: "아이콘 더 보기" })).toHaveAttribute("aria-expanded", "false");
  await edit.getByRole("button", { name: "아이콘 더 보기" }).click();
  await expect(icons).toHaveCount(66);
  await expect(edit.getByRole("button", { name: "🙏 아이콘" })).toHaveAttribute("aria-pressed", "true");
  const lastIcon = edit.getByRole("button", { name: "🎓 아이콘" });
  await lastIcon.press("Space");
  const more = edit.getByRole("button", { name: "아이콘 더 보기" });
  await expect(more).toBeFocused();
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await expect(icons).toHaveCount(6);
  await expect(lastIcon).toHaveAttribute("aria-pressed", "true");
  await expect(edit.getByRole("button", { name: "🙏 아이콘" })).toHaveCount(0);
  await edit.getByRole("button", { name: "수정 완료" }).click();
  const card = page.locator(".habit-card").filter({ hasText: "나의 명상" });
  await expect(card.locator(".habit-emoji")).toHaveText("🎓");
});

test("manually selected time clears a template selection indicator", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await openHome(page);
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  const create = page.getByRole("dialog", { name: "나를 위한 새로운 습관" });
  const template = create.getByRole("button", { name: "독서 20분 템플릿" });
  await template.click();
  await expect(template).toHaveAttribute("aria-pressed", "true");
  await create.getByRole("button",{name:"저녁",exact:true}).click();
  await create.getByLabel("예정 시간").fill("22:10");
  await expect(template).toHaveAttribute("aria-pressed", "false");
  await expect(create.getByPlaceholder("예: 하루 10분 책 읽기")).toHaveValue("독서 20분");
});

