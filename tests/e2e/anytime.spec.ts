import { expect, test } from "@playwright/test";
import { openHome } from "./fixtures/open-home";

test.use({ timezoneId:"Asia/Seoul" });
test.beforeEach(async ({page}) => {
  await page.clock.setFixedTime(new Date("2026-12-15T08:00:00+09:00"));
  await page.setViewportSize({width:320,height:760});
  await openHome(page);
});

test("anytime has a single completion, never blocks a period, and survives reload and undo",async ({page})=>{
  const tab = (name:string) => page.getByRole("tab",{name,exact:true}).click();
  const form = page.getByRole("dialog");
  const button = (name:string) => page.getByRole("button",{name,exact:true});
  await expect(page.locator(".habit-card,.sample-cleanup-strip,.first-habit-hint")).toHaveCount(0);
  await button("물 마시기").click();
  await expect(form.getByLabel("예정 시간")).toHaveCount(0);
  await button("새 습관 추가하기").click();
  await tab("아침");
  await page.locator(".add-button").click();
  await expect(button("아침")).toHaveAttribute("aria-pressed","true");
  await expect(button("새 습관 추가하기")).toBeDisabled();
  await form.getByPlaceholder("예: 하루 10분 책 읽기").fill("아침 고정");
  await button("새 습관 추가하기").click();
  await expect(page.locator(".habit-card h3")).toHaveText(["아침 고정","물 마시기"]);
  await tab("아침");
  await button("아침 고정 실천하기").click();
  await expect(page.locator(".routine-completion-label")).toHaveText("아침 루틴을 모두 마쳤어요");
  await expect(page.locator(".routine-completion-link")).toHaveCount(0);
  await expect(button("물 마시기 실천하기")).toBeVisible();
  await tab("전체");
  await expect(page.locator(".routine-completion-label")).toHaveCount(0);
  await tab("밤");
  await button("물 마시기 실천하기").click();
  await expect(page.locator(".normal-done-toggle")).toHaveText("완료한 습관 1개");
  await expect(page.locator(".routine-completion-label")).toHaveCount(0);
  await tab("낮");
  await expect(page.locator(".normal-done-toggle")).toHaveAttribute("aria-expanded","false");
  await button("실행 취소").click();
  await expect(button("물 마시기 실천하기")).toBeVisible();
  await button("물 마시기 실천하기").click();
  await expect(page.locator(".home-undo")).toBeVisible();
  await page.reload();
  await tab("전체");
  await expect(page.locator(".normal-done-toggle")).toHaveText("완료한 습관 2개");
  await expect(page.locator(".routine-completion-label")).toContainText("오늘의 실천을 모두 마쳤어요");
  await page.locator(".normal-done-toggle").click();
  await expect(page.locator(".habit-card h3")).toHaveText(["아침 고정","물 마시기"]);
});

test("one weekly goal stays in its own section across three periods",async ({page})=>{
  await page.locator(".add-button").click();
  const form=page.getByRole("dialog");
  const pick = (name:string)=>form.getByRole("button",{name,exact:true}).click();
  await pick("더 많은 템플릿 보기");
  await pick("운동");
  await pick("근력 운동 템플릿");
  await expect(form.getByRole("button",{name:"언제든"})).toHaveAttribute("aria-pressed","true");
  await expect(form.locator(".template-categories")).toHaveCount(0);
  await pick("새 습관 추가하기");
  await page.locator(".wh-check").click();
  for (const name of ["아침","낮","밤","전체"]) {
    await page.getByRole("tab",{name,exact:true}).click();
    await expect(page.locator(".wh-today-toggle")).toContainText("오늘 실천한 습관 1개");
    await expect(page.locator(".habit-card")).toHaveCount(0);
  }
  await page.locator(".wh-today-toggle").click();
  await expect(page.locator(".wh-card")).toHaveCount(1);
  await expect(page.locator(".wh-card")).toContainText("2회 남음");
});

test("the anytime tab never announces a finished day while another routine remains", async ({page}) => {
  const tab = (name:string) => page.getByRole("tab",{name,exact:true}).click();
  await page.getByRole("button",{name:"물 마시기",exact:true}).click();
  await page.getByRole("button",{name:"새 습관 추가하기"}).click();
  await tab("아침");
  await page.locator(".add-button").click();
  await page.getByPlaceholder("예: 하루 10분 책 읽기").fill("아침 고정");
  await page.getByRole("button",{name:"새 습관 추가하기"}).click();
  await tab("언제든");
  await page.getByRole("button",{name:"물 마시기 실천하기"}).click();
  await expect(page.locator(".routine-completion-label")).toHaveText("언제든 습관을 모두 마쳤어요");
  await expect(page.locator(".routine-completion-link")).toContainText("다른 시간대에 예정된 습관 1개");
  await page.locator(".routine-completion-link").click();
  await expect(page.getByRole("button",{name:"아침 고정 실천하기"})).toBeVisible();
});
