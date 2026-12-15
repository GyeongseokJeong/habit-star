import { previousInstall } from "./fixtures/previous-install";
import { openHome } from "./fixtures/open-home";
import { expect, test, type Page } from "@playwright/test";

const rgb = (value: string) =>
  value
    .match(/[\d.]+/g)!
    .slice(0, 3)
    .map(Number);

function contrast(first: string, second: string) {
  const luminance = (color: string) => {
    const channels = rgb(color).map((value) => {
      const normalized = value / 255;
      return normalized <= 0.04045
        ? normalized / 12.92
        : ((normalized + 0.055) / 1.055) ** 2.4;
    });
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

async function checkControls(page: Page, theme: "light" | "dark") {
  const dialog = page.getByRole("dialog", { name: "나를 위한 새로운 습관" });
  await expect(dialog).toBeVisible();
  const selected = dialog.getByRole("button", { name: "아침", exact: true });
  const unselected = dialog.getByRole("button", { name: "낮", exact: true });
  await expect(selected).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(async () =>
      page.evaluate(() => {
        const modal = document.querySelector<HTMLDialogElement>(".modal")!;
        return [
          modal.querySelector(".segmented button.selected"),
          modal.querySelector(".repeat-weekdays button.selected"),
          modal.querySelector(".emoji-picker button.selected"),
        ].map((element) => getComputedStyle(element!).backgroundColor);
      }),
    )
    .toEqual(
      Array(3).fill(
        theme === "light" ? "rgb(98, 84, 126)" : "rgb(105, 90, 133)",
      ),
    );
  const colors = await page.evaluate(() => {
    const shell = document.querySelector<HTMLElement>(".byeolharu")!;
    const modal = document.querySelector<HTMLDialogElement>(".modal")!;
    const control = modal.querySelector<HTMLElement>(
      ".segmented button.selected",
    )!;
    const idle = modal.querySelector<HTMLElement>(
      ".segmented button:not(.selected)",
    )!;
    const input = modal.querySelector<HTMLInputElement>('input[type="time"]')!;
    const emoji = modal.querySelector<HTMLElement>(
      ".emoji-picker button.selected",
    )!;
    const weekday = modal.querySelector<HTMLElement>(
      ".repeat-weekdays button.selected",
    )!;
    return {
      scheme: getComputedStyle(modal).colorScheme,
      inputScheme: getComputedStyle(input).colorScheme,
      background: getComputedStyle(modal).backgroundColor,
      foreground: getComputedStyle(modal).color,
      controlBg: getComputedStyle(control).backgroundColor,
      controlFg: getComputedStyle(control).color,
      idleBg: getComputedStyle(idle).backgroundColor,
      idleFg: getComputedStyle(idle).color,
      emojiBg: getComputedStyle(emoji).backgroundColor,
      emojiFont: getComputedStyle(emoji).fontFamily,
      emojiMark: getComputedStyle(emoji, "::after").content,
      weekdayBg: getComputedStyle(weekday).backgroundColor,
      inputBg: getComputedStyle(input).backgroundColor,
      selectedWeight: getComputedStyle(control).fontWeight,
      tokens: {
        selected: getComputedStyle(shell)
          .getPropertyValue("--selection-bg")
          .trim(),
        idle: getComputedStyle(shell).getPropertyValue("--control-bg").trim(),
      },
      targets: [
        ...modal.querySelectorAll<HTMLElement>(
          ".emoji-picker button, .segmented button, .repeat-weekdays button",
        ),
      ].map((element) => {
        const rect = element.getBoundingClientRect();
        return [rect.width, rect.height];
      }),
      overflow: document.documentElement.scrollWidth > innerWidth,
    };
  });
  expect(colors.scheme).toBe(theme);
  expect(colors.inputScheme).toBe(theme);
  expect(colors.background).toBe(
    theme === "light" ? "rgb(255, 255, 255)" : "rgb(23, 29, 41)",
  );
  expect(colors.inputBg).toBe(
    theme === "light" ? "rgb(247, 246, 242)" : "rgb(12, 17, 27)",
  );
  expect(colors.controlBg).toBe(colors.weekdayBg);
  expect(colors.controlBg).toBe(colors.emojiBg);
  expect(colors.controlBg).not.toBe(colors.idleBg);
  expect(colors.emojiFont).toContain("Emoji");
  expect(colors.emojiMark).toContain("✓");
  expect(Number(colors.selectedWeight)).toBeGreaterThanOrEqual(700);
  expect(contrast(colors.controlFg, colors.controlBg)).toBeGreaterThanOrEqual(
    4.5,
  );
  expect(contrast(colors.idleFg, colors.idleBg)).toBeGreaterThanOrEqual(4.5);
  expect(contrast(colors.foreground, colors.background)).toBeGreaterThanOrEqual(
    4.5,
  );
  expect(
    colors.targets.every(([width, height]) => width >= 44 && height >= 44),
  ).toBe(true);
  expect(colors.overflow).toBe(false);
  await expect(unselected).toHaveAttribute("aria-pressed", "false");
}

test("hidden reminder affordances do not distract from keyboard-accessible editor controls in forced colors", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await openHome(page);
  await expect(page.getByRole("button", { name: "알림 메뉴" })).toHaveCount(0);
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "나를 위한 새로운 습관" });
  await expect(dialog.getByRole("switch", { name: "루틴 알림" })).toHaveCount(0);
  const selection = dialog.getByRole("button", { name: "아침", exact: true });
  await selection.focus();
  await page.keyboard.press("Space");
  await expect(selection).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByLabel("예정 시간")).toBeVisible();
});

for (const width of [320, 390, 430]) {
  test(`editor selection and OS/app theme independence at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 820 });
    await openHome(page);
    await expect(
      page.getByRole("button", { name: "새 습관 추가", exact: true }),
    ).toBeEnabled();
    await page
      .getByRole("button", { name: "새 습관 추가", exact: true })
      .click();
    await page.getByPlaceholder("예: 하루 10분 책 읽기").fill("테마 유지");
    await page.getByRole("button", { name: "아침", exact: true }).click();
    await page.getByRole("button",{name:"직접 선택"}).click();
    for (const osTheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: osTheme });
      for (const appTheme of ["light", "dark"] as const) {
        const current = page.locator(".byeolharu");
        if (
          !(await current.evaluate(
            (element, value) => element.classList.contains(value),
            appTheme,
          ))
        ) {
          await page.evaluate(
            (name) => {
              document
                .querySelector<HTMLButtonElement>(
                  `button[aria-label="${name}"]`,
                )!
                .click();
            },
            appTheme === "dark" ? "다크 모드로 전환" : "라이트 모드로 전환",
          );
        }
        await expect(current).toHaveClass(new RegExp(appTheme));
        await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
          "content",
          appTheme === "light" ? /#f7f6f2/i : /#0c111b/i,
        );
        await checkControls(page, appTheme);
        await expect(
          page.getByPlaceholder("예: 하루 10분 책 읽기"),
        ).toHaveValue("테마 유지");
      }
    }
    const days = page.getByRole("group", { name: "반복할 요일" });
    await page.getByRole("button", { name: "평일", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "평일", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(days).toHaveCount(0);
    await page.getByRole("button",{name:"직접 선택"}).click();
    await expect(days.getByRole("button", { pressed: true })).toHaveCount(5);
    await days.getByRole("button", { name: "토요일" }).focus();
    await page.keyboard.press("Space");
    await expect(days.getByRole("button", { name: "토요일" })).toHaveCSS(
      "outline-style",
      "solid",
    );
    await expect(days.getByRole("button", { name: "토요일" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(
      page.getByRole("button", { name: "평일", exact: true }),
    ).toHaveAttribute("aria-pressed", "false");
    await page.getByRole("button", { name: "주말", exact: true }).click();
    await expect(days).toHaveCount(0);
    await page.getByRole("button",{name:"직접 선택"}).click();
    await expect(days.getByRole("button", { pressed: true })).toHaveCount(2);
    await page.getByRole("button", { name: "매일", exact: true }).click();
    await expect(days).toHaveCount(0);
    await page.getByRole("button",{name:"직접 선택"}).click();
    await expect(days.getByRole("button", { pressed: true })).toHaveCount(7);
    const emoji = page.getByRole("button", { name: "📚 아이콘" });
    await emoji.click();
    await expect(emoji).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("button", { name: "🌱 아이콘" }),
    ).toHaveAttribute("aria-pressed", "false");
  });
}

// Keep one data-preservation regression: notification controls are hidden, but
// editing a habit must not erase its previously saved alarmEnabled setting.
test("deferred reminder data survives editing and reload on a narrow dark screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 549 });
  await previousInstall(page);
  await page.getByRole("button", { name: "다크 모드로 전환" }).click();
  await page.getByRole("tab", { name: "전체", exact: true }).click();

  await expect(page.getByRole("button", { name: "알림 메뉴" })).toHaveCount(0);
  await expect(page.locator(".habit-card").first().getByRole("button", { name: /알림/ })).toHaveCount(0);
  await page.getByRole("button", { name: "완료한 습관 1개", exact: true }).click();

  await page.getByRole("button", { name: /^미온수 한 잔 & 영양제, .*기록 상세 열기$/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "습관 수정", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "습관 수정하기" });
  await expect(editor.getByRole("switch", { name: "루틴 알림" })).toHaveCount(0);
  await editor.getByLabel("예정 시간").fill("08:30");
  await editor.getByRole("button", { name: "수정 완료" }).click();
  await expect(page.locator(".habit-card").filter({ has: page.getByRole("heading", { name: "미온수 한 잔 & 영양제" }) })).toContainText("08:30");

  // Wait for the local write to finish before reloading. The screen can update
  // optimistically before IndexedDB does, especially on slower CI runners.
  const readSavedHabit = () => page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("byeolharu-v2");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const tx = db.transaction("scopes", "readonly");
      const state = await new Promise<{ entities: Record<string, { kind: string; data: { title?: string; alarmEnabled?: boolean; scheduledTime?: string } }> }>((resolve, reject) => {
        const request = tx.objectStore("scopes").get("guest");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      return Object.values(state.entities)
        .filter((entry) => entry.kind === "habits")
        .map((entry) => entry.data)
        .find((habit) => habit.title === "미온수 한 잔 & 영양제");
    } finally {
      db.close();
    }
  });
  await expect.poll(readSavedHabit).toMatchObject({ alarmEnabled: true, scheduledTime: "08:30" });
  await page.reload();
  expect(await readSavedHabit()).toMatchObject({ alarmEnabled: true, scheduledTime: "08:30" });

  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await page.getByRole("button", { name: "완료한 습관 1개", exact: true }).click();
  await expect(page.getByRole("button", { name: "알림 메뉴" })).toHaveCount(0);
  const star = page.getByRole("button", { name: "미온수 한 잔 & 영양제 실천 취소" });
  const target = await star.boundingBox();
  expect(target).not.toBeNull();
  expect(target!.width).toBeGreaterThanOrEqual(44);
  expect(target!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
