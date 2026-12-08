import { expect, type Page } from "@playwright/test";

/** Complete the actual new-user selection, not a storage bypass. Existing
 * guest/legacy/member fixtures have no first-choice dialog and are untouched. */
export async function openHome(page: Page, label = "별빛 사슴") {
  await page.goto("/");
  await expect(page.locator("button.starlit-card")).toBeVisible();
  const first = page.getByRole("dialog", { name: "나만의 별자리를 선택해요" });
  if (await first.isVisible()) {
    await first.getByRole("button", { name: label, exact: true }).click();
    await first.getByRole("button", { name: /로 시작하기$/ }).click();
    await expect(first).toHaveCount(0);
  }
}
