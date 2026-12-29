import { expect, type Page } from "@playwright/test";

export async function openRecord(page: Page) {
  await page.locator(".hd-edit").click();
  const sheet = page.locator("dialog.record-sheet");
  await expect(sheet).toBeVisible();
  return sheet;
}

export async function backHome(page: Page) {
  await expect(page.locator(".record-sheet")).toHaveCount(0);
  await page.locator("#weekly-reflection-back").click();
  await expect(page.locator(".hd-header")).toHaveCount(0);
}

export async function completeFromDetail(page: Page, complete = true) {
  const sheet = await openRecord(page);
  await sheet
    .getByRole("button", {
      name: complete ? "실천 완료" : "미완료",
      exact: true,
    })
    .click();
  await sheet
    .getByRole("button", {
      name: complete ? "실천 완료하기" : "실천 취소",
      exact: true,
    })
    .click();
  await backHome(page);
}
