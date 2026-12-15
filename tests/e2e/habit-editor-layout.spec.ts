import { openHome } from "./fixtures/open-home";
import { expect, test } from "@playwright/test";

for (const width of [320, 390, 430]) {
  test(`weekday picker stays on one row and icon choices collapse in a stable order at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 760 });
    await openHome(page);
    if (width === 390) await page.getByRole("button", { name: "다크 모드로 전환" }).click();
    await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "나를 위한 새로운 습관" });
    const days = dialog.getByRole("group", { name: "반복할 요일" });
    await expect(days).toHaveCount(0);
    await dialog.getByRole("button",{name:"직접 선택"}).click();
    const dayButtons = days.getByRole("button");
    await expect(dayButtons).toHaveCount(7);

    const dimensions = await dayButtons.evaluateAll((buttons) =>
      buttons.map((button) => {
        const rect = button.getBoundingClientRect();
        return { top: rect.top, left: rect.left, width: rect.width, height: rect.height };
      }),
    );
    expect(Math.max(...dimensions.map((day) => day.top)) - Math.min(...dimensions.map((day) => day.top))).toBeLessThan(2);
    expect(dimensions.every((day) => day.height >= 44 && day.width >= 44)).toBe(true);
    expect(dimensions.every((day, index) => index === 0 || day.left > dimensions[index - 1].left)).toBe(true);
    expect(await days.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);

    await days.getByRole("button", { name: "수요일" }).click();
    await expect(days.getByRole("button", { name: "수요일" })).toHaveAttribute("aria-pressed", "false");
    await expect(days.getByRole("button", { name: "월요일" })).toHaveAttribute("aria-pressed", "true");

    const palette = dialog.locator("#habit-editor-icons");
    const more = dialog.getByRole("button", { name: "아이콘 더 보기" });
    const labels = () => palette.getByRole("button").evaluateAll(buttons =>
      buttons.map(button => button.getAttribute("aria-label")),
    );
    const shortcuts = await labels();
    expect(shortcuts).toHaveLength(5);
    await more.click();
    const expanded = await labels();
    expect(expanded).toHaveLength(66);

    // Preserve the full order across openings and show just the current extra icon.
    for (const name of ["💻 아이콘", "🌱 아이콘", "💊 아이콘", "🎓 아이콘"]) {
      const icon = palette.getByRole("button", { name, exact: true });
      await icon.click();
      await expect(more).toHaveAttribute("aria-expanded", "false");
      await expect(more).toBeFocused();
      await expect(icon).toHaveAttribute("aria-pressed", "true");
      await expect(icon).toHaveClass(/selected/);
      // A sticky dialog header/footer must not cover either control after folding.
      for (const control of [more, icon]) {
        expect(await control.evaluate(button => {
          const box = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        })).toBe(true);
      }
      expect(await labels()).toEqual(shortcuts.includes(name) ? shortcuts : [...shortcuts, name]);
      await more.click();
      expect(await labels()).toEqual(expanded);
      await expect(icon).toHaveAttribute("aria-pressed", "true");
    }
    await palette.getByRole("button", { name: "🎓 아이콘" }).press("Enter");
    await expect(more).toBeFocused();
    const quick = palette.getByRole("button", { name: "💧 아이콘" });
    await quick.press("Space");
    await expect(quick).toBeFocused();
    await expect(quick).toHaveAttribute("aria-pressed", "true");
    expect(await labels()).toEqual(shortcuts);
    await expect(days.getByRole("button", { name: "수요일" })).toHaveAttribute("aria-pressed", "false");
  });
}

test("choosing an extra-icon template reveals it in its fixed position", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await openHome(page);
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "나를 위한 새로운 습관" });
  await dialog.getByRole("button", { name: "더 많은 템플릿 보기" }).click();
  await dialog.getByRole("button", { name: "영양제 챙기기 템플릿" }).click();
  await expect(dialog.getByRole("button", { name: "💊 아이콘" })).toHaveAttribute("aria-pressed", "true");
  const icons = await dialog.locator("#habit-editor-icons button").evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute("aria-label")),
  );
  // A template never expands the full icon list implicitly. The selected
  // uncommon icon is kept visible in the compact palette.
  expect(icons).toHaveLength(6);
  expect(icons.indexOf("💊 아이콘")).toBe(5);
  expect(icons[0]).toBe("💧 아이콘");
  await expect(dialog.getByRole("button", { name: "아이콘 더 보기" })).toHaveAttribute("aria-expanded", "false");
  await dialog.getByRole("button", { name: "아이콘 더 보기" }).click();
  const expandedIcons = await dialog.locator("#habit-editor-icons button").evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute("aria-label")),
  );
  expect(expandedIcons).toHaveLength(66);
  expect(expandedIcons.indexOf("💊 아이콘")).toBe(12);
  await expect(dialog.getByRole("button", { name: "💊 아이콘" })).toHaveAttribute("aria-pressed", "true");
});
