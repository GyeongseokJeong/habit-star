import { expect, type Page } from "@playwright/test";

export async function openRecap(page: Page) {
  const recap = page.locator(".cal-recap");
  await expect(recap).toBeVisible();
  if (!(await recap.evaluate(node => node.hasAttribute("open")))) {
    await recap.locator("summary").click();
  }
  await expect(recap.locator(".monthly-footprint")).toBeVisible();
}
