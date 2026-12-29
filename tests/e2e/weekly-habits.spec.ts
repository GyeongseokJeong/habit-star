import { openRecord } from "./fixtures/detail";
import { test, expect, type Page } from "@playwright/test";
import { openHome } from "./fixtures/open-home";
test.use({ timezoneId: "Asia/Seoul" });

async function add(page: Page, name: string, mode: string, period?: string) {
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  const form = page.getByRole("dialog", { name: "나를 위한 새로운 습관" });
  await form.getByPlaceholder("예: 하루 10분 책 읽기").fill(name);
  await form.getByRole("button", { name: mode, exact: true }).click();
  if (period) await form.getByRole("button", { name: period, exact: true }).click();
  if (mode === "주간 목표") await form.getByLabel("하루 한 번만 인정").uncheck();
  await form.getByRole("button", { name: "새 습관 추가하기" }).click();
  await expect(form).toHaveCount(0);
}

for (const width of [320, 360, 390, 412, 430])
  test("weekly goals, limits, persistence and close at " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    await page.clock.setFixedTime(new Date("2026-12-14T12:00:00+09:00"));
    await openHome(page);
    if (width === 360 || width === 412)
      await page.getByRole("button", { name: "다크 모드로 전환" }).click();
    await add(page, "운동하기", "주간 목표");
    await add(page, "음주 줄이기", "주간 제한");
    const goal = page.getByRole("button", { name: "운동하기 1회 추가" });
    const limit = page.getByRole("button", { name: "음주 줄이기, 음주한 날 기록" });
    for (let i = 0; i < 2; i++) {
      await goal.click();
      await page.waitForTimeout(400);
    }
    await goal.dblclick({ delay: 75 });
    await expect(page.locator(".wh-card").first()).toContainText("목표 달성");
    await expect(page.locator(".wh-card").first().locator("b")).toHaveText("3");
    await expect(page.locator(".wh-card").last().locator("b")).toHaveText("0");
    await page.getByRole("button", { name: "실행 취소" }).click();
    await expect(page.locator(".wh-card").first().locator("b")).toHaveText("2");
    await page.waitForTimeout(400);
    await limit.click();
    await expect(page.getByRole("button", { name: "음주 줄이기 오늘 기록 취소" })).toBeVisible();
    await page.reload();
    await page.getByRole("tab", { name: "전체", exact: true }).click();
    await expect(page.locator(".wh-card").last().locator("b")).toHaveText("1");
    await page.screenshot({ path: info.outputPath("home.png"), fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.clock.setFixedTime(new Date("2026-12-21T05:00:00+09:00"));
    await page.reload();
    await page.getByRole("tab", { name: "전체", exact: true }).click();
    await page.getByRole("button", { name: /지난주 기록 1개/ }).click();
    const confirm = page.getByRole("dialog", { name: "지난주 기록 확인" });
    await expect(confirm.getByRole("checkbox")).not.toBeChecked();
    await confirm.getByRole("checkbox").check();
    await expect(confirm.locator(".wc-total b")).toHaveText("1점");
    await confirm.getByRole("button", { name: /선택한 1개 확인하기|확인할 기록을 선택해 주세요/ }).click();
    await expect(confirm).toContainText("확인 완료");
  });

test("explicit zero, correction and reconfirmation change the original week's bonus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00+09:00"));
  await openHome(page);
  await add(page, "간식 줄이기", "주간 제한");
  await page.clock.setFixedTime(new Date("2026-12-21T05:00:00+09:00"));
  await page.reload();
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await page.getByRole("button", { name: /지난주 기록 1개/ }).click();
  const confirm = page.getByRole("dialog", { name: "지난주 기록 확인" });
  const submit = confirm.getByRole("button", { name: /선택한 1개 확인하기|확인할 기록을 선택해 주세요/ });
  await expect(submit).toBeDisabled();
  await confirm.getByLabel("0일로 확인").check();
  await submit.click();
  await expect(confirm).toContainText("별빛 +1점");
  await confirm.getByRole("button",{name:/날짜별 기록 수정/}).click();
  await expect(confirm.locator(".wh-stars")).toHaveCount(0);
  await expect(confirm.locator(".wc-days button").first()).toBeDisabled();
  await confirm.locator(".wc-days button").last().click();
  await expect(confirm).toContainText("지난주 별빛 −1점");
  await confirm.getByRole("button",{name:"변경 내용 저장"}).click();
  await expect(confirm).toContainText("다시 확인");
  await expect(confirm.locator(".wc-total b")).toHaveCount(0);
  await expect(confirm.getByLabel("1일이 맞아요")).not.toBeChecked();
  await confirm.getByLabel("1일이 맞아요").check();
  await submit.click();
  await expect(confirm).toContainText("별빛 +1점");
  await expect(confirm.locator(".wc-total b")).toHaveText("1점");
});

test("weekly target drafts persist across modes and a scheduled change can be cancelled", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00+09:00"));
  await openHome(page);
  await add(page, "달리기", "주간 목표");
  const openEditor = async () => {
    await page.locator(".wh-name").first().click();
    await page.getByRole("button", { name: "습관 설정", exact: true }).click();
    return page.getByRole("dialog", { name: "습관 수정하기" });
  };
  const form = await openEditor();
  await form.getByLabel("주간 횟수").fill("6");
  await form.getByRole("button", { name: "주간 제한", exact: true }).click();
  await form.getByRole("button", { name: "주간 목표", exact: true }).click();
  await expect(form.getByLabel("주간 횟수")).toHaveValue("6");
  await form.getByRole("button", { name: "수정 완료" }).click();
  await expect(page.locator(".wh-name")).toContainText("다음 주부터 주 6회 목표");
  await page.reload();
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await openEditor();
  await form.getByRole("button", { name: "변경 예약 취소" }).click();
  await expect(form.getByLabel("주간 횟수")).toHaveValue("3");
  await form.getByRole("button", { name: "수정 완료" }).click();
  await expect(form).toHaveCount(0);
  await expect(page.locator(".wh-name")).not.toContainText("다음 주부터");
});

test("overview separates weekly targets from limits and folds completed goals",async({page})=>{
 await page.clock.setFixedTime(new Date("2026-12-14T12:00:00+09:00"));
 await openHome(page);
 await add(page,"음주 줄이기","주간 제한");
 const open=page.getByRole("button",{name:"이번 주 현황"});
 await open.click();
 const sheet=page.getByRole("dialog",{name:"이번 주 현황"});
 await expect(sheet.locator(".wk-hero")).toHaveCount(0);
 await expect(sheet).toContainText("기록 없음");
 await sheet.getByRole("button",{name:"닫기"}).click();
 await add(page,"운동하기","주간 목표");
 for(let j=0;j<3;j++){
   await page.getByRole("button",{name:"운동하기 1회 추가"}).click();
   await page.waitForTimeout(420);
 }
 await open.click();
 await expect(sheet.locator(".wk-win")).toContainText("모두 달성했어요!");
 await expect(sheet.locator(".wk-win")).toHaveClass(/wk-shine/);
 await sheet.getByRole("button",{name:"닫기"}).click();
 await open.click();
 await expect(sheet.locator(".wk-win")).not.toHaveClass(/wk-shine/);
 const fold=sheet.getByRole("button",{name:"달성한 목표 1개"});
 await expect(fold).toHaveAttribute("aria-expanded","false");
 await fold.click();
 await expect(sheet).toContainText("운동하기");
});

test("partial confirmation leaves the other habit pending after reopening",async({page})=>{
 await page.clock.setFixedTime(new Date("2026-12-14T12:00:00+09:00"));
 await openHome(page);
 await add(page,"음주 줄이기","주간 제한");
 await add(page,"야식 줄이기","주간 제한");
 await page.clock.setFixedTime(new Date("2026-12-22T04:00:00+09:00"));
 await page.reload();
 await page.getByRole("tab",{name:"전체",exact:true}).click();
 await page.getByRole("button",{name:/지난주 기록 2개/}).click();
 const dialog=page.getByRole("dialog",{name:"지난주 기록 확인"});
 await dialog.getByRole("checkbox",{name:/야식/}).check();
 await dialog.getByRole("button",{name:"선택한 1개 확인하기"}).click();
 await expect(dialog.getByRole("checkbox")).toHaveCount(1);
 await dialog.getByRole("button",{name:"나중에 확인"}).click();
 await page.getByRole("button",{name:/지난주 기록 1개/}).click();
 await expect(dialog.getByRole("checkbox",{name:/음주/})).not.toBeChecked();
 await expect(dialog.locator(".wc-total b")).toHaveText("1점");
});

test("first week and Tuesday return share a single notice and preserve prior weeks",async({page})=>{
 await page.clock.setFixedTime(new Date("2026-12-16T12:00:00+09:00"));
 await openHome(page);
 await add(page,"조깅","주간 목표","저녁");
 await page.getByRole("button",{name:"조깅 1회 추가"}).click();
 const chart=page.getByRole("button",{name:"이번 주 현황",exact:true});
 await chart.click();
 const dialog=page.getByRole("dialog",{name:"이번 주 현황"});
 await expect(dialog).toContainText("12월 21일 월요일");
 await expect(dialog).not.toContainText("최근 4주");
 await dialog.getByRole("button",{name:"닫기"}).click();
 await page.clock.setFixedTime(new Date("2026-12-22T08:00:00+09:00"));
 await page.reload();
 const morning = page.getByRole("tab",{name:"아침",exact:true});
 await morning.click();
 await expect(page.locator(".wh-heading")).toHaveCount(0);
 await page.locator(".wk-notice").click();
 await expect(page.locator("#cal-review")).toHaveAttribute("aria-selected","true");
 await expect(page.locator(".rv-week:not(.rv-dates)")).toContainText("적응 주");
 await page.getByRole("button",{name:"홈으로 돌아가기"}).click();
 await expect(morning).toBeFocused();
 await page.reload();
 await page.getByRole("tab",{name:"전체",exact:true}).click();
 await expect(page.locator(".wk-notice")).toHaveCount(0);
 await add(page,"야식 줄이기","주간 제한");
 await chart.click();
 await expect(dialog).toContainText("첫 주는 기록만");
 await dialog.getByRole("button",{name:"최근 4주 돌아보기"}).click();
 await expect(page.locator(".rv-dates .rv-cells small")).toHaveCount(4);
 await page.getByRole("button",{name:"이번 주 현황으로 돌아가기"}).click();
 await expect(dialog).toBeVisible();
});

test("first check in overview commits once, undoes and survives reload",async({page})=>{
 await page.setViewportSize({width:320,height:640});
 await page.clock.setFixedTime(new Date("2026-12-16T12:00:00+09:00"));
 await openHome(page,"은하 고래");
 await add(page,"걷기","주간 목표");
 const chart=page.getByRole("button",{name:"이번 주 현황",exact:true});
 await chart.click();
 const dialog=page.getByRole("dialog",{name:"이번 주 현황"});
 await expect(dialog).toContainText("첫 별을 밝혀볼까요?");
 const check=dialog.getByRole("button",{name:"걷기 첫 실천 기록하기"});
 await check.dblclick({delay:40});
 await expect(dialog).toContainText("첫 실천을 기록했어요!");
 await expect(dialog.locator(".wk-row")).toContainText("1 / 3회");
 await dialog.getByRole("button",{name:"실행 취소"}).click();
 await expect(check).toBeVisible();
 await check.click();
 await expect(dialog).toContainText("첫 실천을 기록했어요!");
 await page.reload();
 await page.getByRole("tab",{name:"전체",exact:true}).click();
 await chart.click();
 await expect(check).toHaveCount(0);
 await expect(dialog.locator(".wk-row")).toContainText("1 / 3회");
 await expect(dialog.locator(".wk-hero")).toHaveCSS("background-image",/whale/);
});

test("explicit Today navigation ignores legacy folds after reviewing a busy week", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.clock.setFixedTime(new Date("2026-12-15T12:00:00+09:00"));
  await page.addInitScript(() => {
    localStorage.setItem("byeolharu_v1_day", "2026-12-15");
    localStorage.setItem("byeolharu_v1_habits", JSON.stringify(Array.from({ length: 10 }, (_, i) => ({
      id: "routine-" + i, title: "일일 습관 " + i, icon: "🌱", timeGroup: "morning",
      alarmEnabled: false, completed: false, rating: 0, memo: "",
    }))));
  });
  await openHome(page);
  await add(page, "운동하기", "주간 목표");
  const periods = page.locator(".home-periods button");
  await expect(periods).toHaveCount(0);
  const daily = page.locator("#daily-habits");
  await page.evaluate(() => {
    localStorage.setItem("home-fold:guest:daily", "1");
    localStorage.setItem("home-fold:guest:weekly", "1");
  });
  await page.reload();
  await expect(daily).toBeVisible();
  await expect(page.locator(".home-fold")).toHaveCount(0);
  await expect(page.locator(".wh-card")).toHaveCount(1);
  await page.locator("#home-review").click();
  await page.locator("#cal-review").click();
  await expect(page.locator(".weekly-reflection")).toBeVisible();
  await page.getByRole("button", { name: "오늘의 습관", exact: true }).click();

  await expect(daily).toBeVisible();
  await expect(page.locator("#tab-all")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".normal-pending-list .habit-card")).toHaveCount(10);
  await expect(page.locator(".wh-card")).toHaveCount(1);
});

test("Monday removal keeps last week's limit readable without an impossible confirmation", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00+09:00"));
  await openHome(page);
  await add(page, "간식 줄이기", "주간 제한");
  await add(page, "야식 줄이기", "주간 제한");
  await page.clock.setFixedTime(new Date("2026-12-21T08:00:00+09:00"));
  await page.reload();
  await page.getByRole("tab", { name: "전체", exact: true }).click();
  await page.locator(".wh-name").filter({ hasText: "간식 줄이기" }).click();
  await page.getByRole("button", { name: "습관 설정", exact: true }).click();
  await page.getByRole("button", { name: "이 습관 삭제하기" }).click();
  await page.getByRole("button", { name: "삭제하기", exact: true }).click();
  await page.locator("#home-review").click();
  await page.locator("#cal-review").click();
  await expect(page.locator(".rv-chip")).toContainText("1개");
  await page.locator(".rv-chip").click();
  await expect(page.locator(".rv-name")).toHaveCount(1);
  await expect(page.locator(".rv-name")).toContainText("야식 줄이기");
  await page.locator(".rv-filters").getByText("전체", { exact: true }).click();
  await page.getByRole("button", { name: "간식 줄이기 상세" }).click();
  await expect(page.locator(".hd-sky").filter({ hasText: "지난주" })).toContainText("미확인");
  await expect(page.getByText(/지난주 제한 기록 확인하기/)).toHaveCount(0);
  await expect(page.getByLabel("습관 설정")).toHaveCount(0);
  await page.getByLabel("뒤로 가기").click();
  await page.getByRole("button", { name: "야식 줄이기 상세" }).click();
  await page.getByText(/지난주 제한 기록 확인하기/).click();
  await expect(page.getByRole("checkbox")).toHaveCount(1);
  const confirm = page.getByRole("dialog", { name: "지난주 기록 확인" });
  await confirm.getByLabel("0일로 확인").check();
  await confirm.getByRole("button", { name: /선택한 1개 확인하기/ }).click();
  await expect(confirm).toContainText("별빛 +1점");
  await confirm.getByLabel("닫기").click();
  await page.getByLabel("뒤로 가기").click();
  await expect(page.locator(".rv-name")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "확인할 기록", exact: true })).toHaveCount(0);
  await expect(page.getByText(/지난주 제한 기록 확인하기/)).toHaveCount(0);
});

test("V4-C.1 zero is opt-in, survives reload and does not confirm a limit week", async ({page},info)=>{
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00+09:00"));
  await page.setViewportSize({width:320,height:770});
  await openHome(page);
  await add(page,"음주 줄이기","주간 제한");
  const detail = page.locator("button.wh-name").filter({hasText:"음주 줄이기"});
  await detail.click();
  await expect(page.locator(".hd-metric")).toHaveText("—");
  await expect(page.locator(".hd-metric svg")).toHaveCount(0);
  await expect(page.locator(".hd-actions [aria-haspopup=dialog]")).toHaveCount(0);
  await page.locator(".hd-edit").click();
  const sheet=page.getByRole("dialog",{name:"오늘 기록하기"});
  const save=sheet.getByRole("button",{name:"기록 저장",exact:true});
  await expect(save).toBeDisabled();
  await sheet.getByRole("button",{name:/음주 없음/}).click();
  await save.click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator(".rv-days [aria-current=date]")).toContainText("없음");
  await page.reload();
  await detail.click();
  await expect(page.locator(".hd-metric")).toContainText("0일");
  await page.clock.setFixedTime(new Date("2026-12-22T05:00:00+09:00"));
  await page.reload();
  await detail.click();
  await page.getByRole("button",{name:"이전 주",exact:true}).click();
  await expect(page.locator(".hd-message")).toContainText("기록 미확인");
  await expect(page.locator(".hd-metric")).toHaveText("—");
  await expect(page.locator(".hd-edit")).toHaveCount(0);
  await expect(page.locator(".rv-days button").last()).toContainText("미확인");
  await expect(page.locator(".rv-days button").first()).toContainText("없음");
  await page.screenshot({path:info.outputPath("limit-missing.png"),fullPage:true});
  await page.getByLabel("이번 주로 돌아가기").click();
  await expect(page.locator(".rv-days [aria-current=date]")).toContainText("22");
  await page.getByText("최근 2주",{exact:true}).click();
  await expect(page.locator(".hd-week").last()).toContainText("미확인");
  await page.getByRole("dialog",{name:"주별 기록"}).getByLabel("닫기").click();
});

test("V4-C.1 preserves a long title, the selected day and today at large type",async ({page},info)=>{
  await page.clock.setFixedTime(new Date("2026-12-16T12:00:00+09:00"));
  await page.setViewportSize({width:320,height:800});
  await openHome(page);
  const title="퇴근 후 코어 근력 운동과 전신 스트레칭";
  await add(page,title,"주간 목표");
  await page.locator("button.wh-name").filter({hasText:title}).click();
  await page.getByLabel("12.15 기록 보기").click();
  await expect(page.locator(".hd-locked")).toContainText("예정된 기록이 없어요");
  await page.clock.setFixedTime(new Date("2026-12-17T12:00:00+09:00"));
  await page.reload();
  await page.locator("button.wh-name").filter({hasText:title}).click();
  await page.evaluate(()=>document.documentElement.style.fontSize="130%");
  const name=page.locator(".hd-expand");
  await expect(name).toBeVisible();
  await name.click();
  await expect(name).toHaveAttribute("aria-expanded","true");
  await expect(name).toHaveText(title);
  await page.getByLabel("12.16 기록 보기").click();
  await expect(page.locator(".hd .rv-days [aria-current=date]")).toContainText("17");
  await expect(page.locator(".hd .rv-days [aria-pressed=true]")).toContainText("16");
  await expect(page.locator(".hd-edit")).toHaveText("16일 기록하기");
  expect(await page.locator(".hd-panel").evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await page.screenshot({path:info.outputPath("large.png"),fullPage:true});
});

test("V4-C.1 pages older weeks without moving the detail until a row is chosen", async ({page})=>{
  await page.setViewportSize({width:360,height:780});
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00+09:00"));
  await openHome(page);
  await add(page,"근력 운동","주간 목표");
  await page.clock.setFixedTime(new Date("2027-01-11T12:00:00+09:00"));
  await page.reload();
  await page.locator("button.wh-name").filter({hasText:"근력 운동"}).click();
  await page.getByRole("button",{name:"최근 4주",exact:true}).click();
  const sheet=page.getByRole("dialog",{name:"주별 기록"});
  await expect(sheet.locator(".hd-week")).toHaveCount(4);
  await sheet.getByLabel("이전 4주").click();
  await expect(sheet.locator(".hd-week")).toHaveCount(1);
  await expect(sheet.locator(".hd-week")).toContainText("12.14");
  await expect(page.locator(".hd-panel .rv-period")).toContainText("01.11");
  await sheet.getByLabel("다음 4주").click();
  await expect(sheet.getByLabel("다음 4주")).toBeDisabled();
  await sheet.locator(".hd-week").last().click();
  await expect(page.locator(".hd-panel .rv-period")).toContainText("12.21");
  await page.getByLabel("이번 주로 돌아가기").click();
  await expect(page.locator(".hd .rv-days [aria-current=date]")).toHaveAttribute("aria-pressed","true");
});

test("V4-C.1 keeps Sunday at zero when correcting a confirmed week on Monday", async ({page}) => {
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00+09:00"));
  await openHome(page);
  await add(page, "음주 줄이기", "주간 제한");
  await page.clock.setFixedTime(new Date("2026-12-20T12:00:00+09:00"));
  await page.reload();
  await page.getByRole("button", { name: "음주 줄이기, 음주한 날 기록" }).click();
  await expect(page.locator(".wh-card b")).toHaveText("1");
  await page.clock.setFixedTime(new Date("2026-12-21T06:00:00+09:00"));
  await page.reload();
  await page.getByRole("button", { name: /지난주 기록 1개/ }).click();
  const confirm = page.getByRole("dialog", { name: "지난주 기록 확인" });
  await confirm.getByLabel("1일이 맞아요").check();
  await confirm.getByRole("button", { name: /선택한 1개 확인하기/ }).click();
  await expect(confirm).toContainText("확인 완료");
  await confirm.getByLabel("닫기").click();
  async function previousWeek() {
    await page.locator("button.wh-name").filter({ hasText: "음주 줄이기" }).click();
    await page.getByRole("button", { name: "이전 주", exact: true }).click();
  }
  await previousWeek();
  const sunday = page.locator(".rv-days button").last();
  await expect(sunday).toContainText("음주");
  await sunday.click();
  await page.locator(".hd-edit").click();
  const sheet = page.getByRole("dialog", { name: "20일 기록 수정" });
  await sheet.getByRole("button",{name:"음주 없음"}).click();
  await sheet.getByRole("button", { name: "수정 완료", exact: true }).click();
  await expect(sheet).toHaveCount(0);
  await expect(sunday).toContainText("없음");
  await page.reload();
  await previousWeek();
  await expect(sunday).toContainText("없음");
  await expect(page.locator(".hd-message")).toContainText("기록 확인이 필요해요");
  await expect(page.locator(".hd-metric")).toHaveText("—");
});

test("V5.2-A.1 limit memo preserves unknown until an explicit choice and survives correction", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00+09:00"));
  await page.setViewportSize({ width: 320, height: 640 });
  await openHome(page);
  await add(page, "음주 줄이기", "주간 제한");
  const detail = page.locator("button.wh-name").filter({ hasText: "음주 줄이기" });
  await detail.click();
  const today = page.locator(".hd .rv-days [aria-current=date]");
  const sheet = await openRecord(page);
  await expect(sheet.locator(".record-options [aria-pressed=true]")).toHaveCount(0);
  await sheet.getByRole("textbox").fill("약속이 있어요");
  await expect(sheet.locator(".record-save-note")).toContainText("미확인 유지");
  await sheet.getByRole("button", { name: "메모 저장" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator(".home-notice-message")).toContainText("메모만 저장했어요 · 미확인 유지");
  await expect(today).toContainText("미확인");
  await page.reload();
  await detail.click();
  await expect(today).toHaveAttribute("aria-label", /미확인 · 메모 있음/);
  await openRecord(page);
  await expect(sheet.getByRole("textbox")).toHaveValue("약속이 있어요");
  await sheet.getByRole("button", { name: "음주 없음" }).click();
  // A deliberate zero is an unsaved edit even when the numeric count stays at zero.
  await sheet.getByRole("button", { name: "닫기" }).click();
  const prompt = page.getByRole("dialog", { name: "저장하지 않고 나갈까요?" });
  await prompt.getByRole("button", { name: "계속 작성" }).click();
  await expect(sheet.getByRole("button", { name: "음주 없음" })).toHaveAttribute("aria-pressed", "true");
  await sheet.getByRole("button", { name: "기록 저장", exact: true }).click();
  await expect(today).toContainText("없음");
  await openRecord(page);
  await sheet.getByRole("button", { name: "음주함" }).click();
  await sheet.getByRole("button", { name: "수정 완료" }).click();
  await expect(today).toContainText("음주");
  for (const d of [15, 16]) {
    await page.clock.setFixedTime(new Date("2026-12-" + d + "T12:00:00+09:00"));
    await page.reload();
    await detail.click();
    await openRecord(page);
    await sheet.getByRole("button", { name: "음주함" }).click();
    await expect(sheet.locator(".record-hint")).toContainText(d === 15 ? "한도 도달" : "1일 초과");
    await sheet.getByRole("button", { name: "기록 저장", exact: true }).click();
    await expect(today).toContainText("음주");
  }
  await expect(page.locator(".hd-message")).toContainText("초과");
  await openRecord(page);
  await sheet.getByRole("button", { name: "음주 없음" }).click();
  await expect(sheet.locator(".record-hint")).toContainText("한도 이내로 돌아와요");
  await sheet.getByRole("button", { name: "수정 완료" }).click();
  await expect(page.locator(".hd-metric")).toHaveText("2일");
  await expect(today).toContainText("없음");
});

test("V5.2-A.1 repeated goal stops at target and allows memo only on another day", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-14T12:00:00+09:00"));
  await openHome(page);
  await add(page, "운동하기", "주간 목표");
  const detail = page.locator("button.wh-name").filter({ hasText: "운동하기" });
  await detail.click();
  const sheet = await openRecord(page);
  const plus = sheet.getByRole("button", { name: "기록 늘리기" });
  for (let i = 0; i < 3; i++) await plus.click();
  await expect(plus).toBeDisabled();
  await expect(sheet.locator(".record-hint")).toContainText("목표를 달성");
  await sheet.getByRole("button", { name: "기록 저장", exact: true }).click();
  await expect(page.locator(".hd-metric")).toContainText("3 / 3회");
  await page.clock.setFixedTime(new Date("2026-12-15T12:00:00+09:00"));
  await page.reload();
  await page.locator(".wh-achieved-toggle").click();
  await detail.click();
  await expect(page.locator(".hd-edit")).toHaveText("오늘 메모 남기기");
  await openRecord(page);
  await expect(plus).toHaveCount(0);
  await sheet.getByRole("button", { name: "뿌듯함" }).click();
  await sheet.getByRole("button", { name: "메모 저장" }).click();
  await expect(page.locator(".hd-edit")).toHaveText("오늘 메모 수정");
  await expect(page.locator(".hd-metric")).toContainText("3 / 3회");
  await expect(page.locator(".hd .rv-days [aria-current=date]")).toHaveAttribute("aria-label", /0회 · 메모 있음/);
});
