import { expect, type Page } from "@playwright/test";

/** Complete the actual new-user selection, not a storage bypass. Existing
 * guest/legacy/member fixtures have no first-choice dialog and are untouched. */
export async function openHome(page: Page, label = "별빛 사슴") {
  await page.goto("/");
  await expect(page.locator("button.starlit-card")).toBeVisible();
  // The hero and the optional dialog mount together. showModal() runs
  // later in an effect, so checking visibility here can miss a new guest.
  const first = page.locator("dialog.constellation-first-choice");
  if (await first.count()) {
    await expect(first).toBeVisible();
    await expect(first).toHaveAccessibleName("나만의 별자리를 선택해요");
    await first.getByRole("button", { name: label, exact: true }).click();
    await first.getByRole("button", { name: /로 시작하기$/ }).click();
    await expect(first).toHaveCount(0);
  }
}
