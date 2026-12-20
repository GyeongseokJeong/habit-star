import { expect, type Page } from "@playwright/test";

// Exercise the secondary statistics path even for a current or empty month.
export async function openRecap(page: Page) {
  const footprint = page.locator(".cal-recap .monthly-footprint");
  if (!(await footprint.isVisible())) {
    await page.getByRole("button", { name: /습관 선택,/ }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "습관별 통계" })
      .click();
  }
  await expect(footprint).toBeVisible();
}
