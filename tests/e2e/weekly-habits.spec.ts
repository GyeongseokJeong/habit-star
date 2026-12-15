import { test, expect, type Page } from "@playwright/test";
import { openHome } from "./fixtures/open-home";
test.use({timezoneId:"Asia/Seoul"});

async function add(page:Page, name:string, mode:string) {
  await page.getByRole("button",{name:"새 습관 추가",exact:true}).click();
  const form=page.getByRole("dialog",{name:"나를 위한 새로운 습관"});
  await form.getByPlaceholder("예: 하루 10분 책 읽기").fill(name);
  await form.getByRole("button",{name:mode,exact:true}).click();
  if(mode==="주간 목표") await form.getByLabel("하루 한 번만 인정").uncheck();
  await form.getByRole("button",{name:"새 습관 추가하기"}).click();
  await expect(form).toHaveCount(0);
}

for (const width of [320,360,390,412,430]) test("weekly goals, limits, persistence and close at "+width,async({page}, info)=>{
  await page.setViewportSize({width,height:844});
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00+09:00"));
  await openHome(page);
  if(width===360 || width===412) await page.getByRole("button",{name:"다크 모드로 전환"}).click();
  await add(page,"운동하기","주간 목표");
  await add(page,"음주 줄이기","주간 제한");
  const goal=page.getByRole("button",{name:"운동하기 실천하기"});
  const limit=page.getByRole("button",{name:"음주 줄이기 1회 기록"});
  for(let i=0;i<2;i++){await goal.click();await page.waitForTimeout(400);}
  await goal.dblclick({delay:75});
  await expect(page.locator(".wh-card").first()).toContainText("목표 달성");
  await expect(page.locator(".wh-card").first().locator("b")).toHaveText("3");
  await expect(page.locator(".wh-card").last().locator("b")).toHaveText("0");
  await page.getByRole("button",{name:"실행 취소"}).click();
  await expect(page.locator(".wh-card").first().locator("b")).toHaveText("2");
  await page.waitForTimeout(400);
  await limit.click();
  await expect(page.getByRole("button",{name:"음주 줄이기 오늘 기록 취소"})).toBeVisible();
  await page.reload();
  await page.getByRole("tab",{name:"전체",exact:true}).click();
  await expect(page.locator(".wh-card").last().locator("b")).toHaveText("1");
  await page.screenshot({path:info.outputPath("home.png"),fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.clock.setFixedTime(new Date("2026-12-21T05:00:00+09:00"));
  await page.reload();
  await page.getByRole("tab",{name:"전체",exact:true}).click();
  await page.getByRole("button",{name:/지난주 기록 1개/}).click();
  const confirm=page.getByRole("dialog",{name:"지난주 확인"});
  await expect(confirm.getByRole("checkbox")).not.toBeChecked();
  await confirm.getByRole("checkbox").check();
  await expect(confirm).toContainText("별빛 +1점");
  await confirm.getByRole("button",{name:"선택한 기록 확인하기"}).click();
  await expect(page.getByRole("dialog",{name:"주간 돌아보기"})).toContainText("1개 달성");
});
