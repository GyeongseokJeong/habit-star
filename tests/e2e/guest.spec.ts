import { backHome, openRecord } from "./fixtures/detail";
import { openHome } from "./fixtures/open-home";
import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
test("legacy data survives migration, edits, reload, record-day snapshot and backup", async ({
  page,
}) => {
  const h = {
    id: "old",
    title: "기존 습관",
    icon: "📚",
    timeGroup: "night",
    alarmEnabled: false,
    completed: true,
    rating: 0,
    memo: "소중한 기록",
  };
  const raw = JSON.stringify([h]);
  await page.addInitScript(
    ({ raw }) => {
      if (!localStorage.getItem("fixture")) {
        localStorage.setItem("fixture", "1");
        localStorage.setItem("byeolharu_v1_habits", raw);
        localStorage.setItem("byeolharu_v1_day", "2026-01-01");
        localStorage.setItem("byeolharu_v1_theme", "dark");
        localStorage.setItem(
          "byeolharu_v1_history",
          JSON.stringify({ "2026-01-01": JSON.parse(raw) }),
        );
      }
    },
    { raw },
  );
  await openHome(page);
  await page.getByRole("tab", { name: /전체/ }).click();
  await expect(
    page.getByRole("heading", { name: "기존 습관", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  await page.getByPlaceholder("예: 하루 10분 책 읽기").fill("새로운 습관");
  await page
    .getByRole("button", { name: "새 습관 추가하기", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "새로운 습관", exact: true }),
  ).toBeVisible();
  await page.reload();
  await page.getByRole("tab", { name: /전체/ }).click();
  await expect(
    page.getByRole("heading", { name: "새로운 습관", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("byeolharu_v1_habits")),
  ).toBe(raw);
  await page.getByRole("button", { name: "계정 및 데이터 관리" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "데이터 관리", exact: true }).click();
  await page.getByRole("button", { name: "기록 백업 내려받기" }).click();
  const backupFile = await download;
  expect(backupFile.suggestedFilename()).toContain("byeolharu-backup");
  const backup = JSON.parse(await readFile((await backupFile.path())!, "utf8"));
  const past = Object.values(backup.state.entities).find((e: unknown) => {
    const row = e as { kind: string; day: string };
    return row.kind === "habit_entries" && row.day === "2026-01-01";
  });
  expect(past).toMatchObject({
    data: {
      title: "기존 습관",
      completed: true,
      rating: 0,
      memo: "소중한 기록",
    },
  });
  expect(
    await page.evaluate(() =>
      Object.fromEntries(
        ["habits", "history", "day", "theme"].map((k) => [
          k,
          localStorage.getItem(`byeolharu_v1_${k}`),
        ]),
      ),
    ),
  ).toEqual({
    habits: raw,
    history: JSON.stringify({ "2026-01-01": JSON.parse(raw) }),
    day: "2026-01-01",
    theme: "dark",
  });
});
test("repeat presets and weekdays update today's list and rate without losing edits", async ({
  page,
}) => {
  await openHome(page);
  await expect(
    page.getByRole("button", { name: "새 습관 추가", exact: true }),
  ).toBeEnabled();
  const day = await page.evaluate(() => { const now = new Date(); if (now.getHours() < 5) now.setDate(now.getDate() - 1); return now.getDay(); });
  const restPreset = day === 0 || day === 6 ? "평일" : "주말";
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  await page.getByPlaceholder("예: 하루 10분 책 읽기").fill("요일 반복 습관");
  await page.getByRole("button", { name: restPreset, exact: true }).click();
  await expect(
    page.getByRole("button", { name: restPreset, exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("button", { name: "새 습관 추가하기", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "요일 반복 습관 반복 요일 수정" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "요일 반복 습관", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "요일 반복 습관 반복 요일 수정" })
    .click();
  await page.getByRole("button",{name:"직접 선택"}).click();
  const todayLabel = [
    "일요일",
    "월요일",
    "화요일",
    "수요일",
    "목요일",
    "금요일",
    "토요일",
  ][day];
  await page.getByRole("button", { name: todayLabel, exact: true }).click();
  await expect(
    page.getByRole("button", { name: todayLabel, exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "수정 완료", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "요일 반복 습관", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "요일 반복 습관 실천하기" }).click();
  const rateWithHabit = await page
    .locator(".completion-metric .metric-value")
    .innerText();
  await page.getByRole("button", { name: /^요일 반복 습관, .*기록 상세 열기$/ }).click();
  await page.getByRole("button", { name: "습관 설정", exact: true }).click();
  await page.getByRole("button", { name: restPreset, exact: true }).click();
  await page.getByRole("button", { name: "수정 완료", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "요일 반복 습관 반복 요일 수정" }),
  ).toBeVisible();
  expect(
    await page.locator(".completion-metric .metric-value").innerText(),
  ).not.toBe(rateWithHabit);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "요일 반복 습관 반복 요일 수정" }),
  ).toBeVisible();
});
test("malformed legacy data is preserved and recovery is visible", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("byeolharu_v1_habits", "{broken");
    localStorage.setItem("byeolharu_v1_day", "2026-01-01");
  });
  await openHome(page);
  await page.getByRole("button", { name: "계정 및 데이터 관리" }).click();
  await page.getByRole("button", { name: "데이터 관리", exact: true }).click();
  await expect(page.getByText("원본 복구 확인 필요")).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("byeolharu_v1_habits")),
  ).toBe("{broken");
});
test("two tabs preserve independent edits", async ({ page, context }) => {
  await openHome(page);
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  await page.getByPlaceholder("예: 하루 10분 책 읽기").fill("탭 테스트");
  await page
    .getByRole("button", { name: "새 습관 추가하기", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "탭 테스트", exact: true }),
  ).toBeVisible();
  const second = await context.newPage();
  await openHome(second);
  await second.getByRole("tab", { name: /전체/ }).click();
  await expect(
    second.getByRole("heading", { name: "탭 테스트", exact: true }),
  ).toBeVisible();
  await second
    .getByRole("button", { name: "탭 테스트 실천하기", exact: true })
    .click();
  await page.locator(".normal-done-toggle").click();
  await expect(
    page.getByRole("button", { name: "탭 테스트 실천 취소", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("backup restores into a new guest browser without overwriting another dataset", async ({
  page,
  browser,
}) => {
  await openHome(page);
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  await page.getByPlaceholder("예: 하루 10분 책 읽기").fill("복원할 습관");
  await page
    .getByRole("button", { name: "새 습관 추가하기", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "복원할 습관", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "계정 및 데이터 관리" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "데이터 관리", exact: true }).click();
  await page.getByRole("button", { name: "기록 백업 내려받기" }).click();
  const file = await (await download).path();
  const next = await browser.newContext();
  try {
    const target = await next.newPage();
    await openHome(target);
    await target.getByRole("button", { name: "계정 및 데이터 관리" }).click();
    await target.getByRole("button", { name: "데이터 관리", exact: true }).click();
    await target.getByText("백업 파일 복원", { exact: true }).click();
    await expect(
      target.getByLabel("백업 파일 선택"),
    ).toBeEnabled();
    await target
      .getByLabel("백업 파일 선택")
      .setInputFiles(file!);
    await expect(target.getByText("백업을 복원했습니다.")).toBeVisible();
    await target.getByRole("button", { name: "닫기", exact: true }).click();
    await target.getByRole("tab", { name: /전체/ }).click();
    await expect(
      target.getByRole("heading", { name: "복원할 습관", exact: true }),
    ).toBeVisible();
  } finally {
    await next.close();
  }
});

test("editing, star cancellation, plain completion, deferred reminders, theme and deletion survive reload", async ({
  page,
}) => {
  await openHome(page);
  await page.getByRole("button", { name: "새 습관 추가", exact: true }).click();
  await page.getByPlaceholder("예: 하루 10분 책 읽기").fill("기능 회귀 습관");
  await page
    .getByRole("button", { name: "새 습관 추가하기", exact: true })
    .click();
  await page.getByRole("button", { name: /^기능 회귀 습관, .*기록 상세 열기$/ }).click();
  await page.getByRole("button", { name: "습관 설정", exact: true }).click();
  await page.getByPlaceholder("예: 하루 10분 책 읽기").fill("수정된 습관");
  await page.getByRole("button",{name:"저녁",exact:true}).click();
  await page.getByLabel("예정 시간", { exact: true }).fill("23:59");
  await expect(page.getByRole("switch", { name: "루틴 알림" })).toHaveCount(0);
  await page.getByRole("button", { name: "수정 완료", exact: true }).click();
  await page
    .getByRole("button", { name: "수정된 습관 실천하기", exact: true })
    .dblclick({ delay: 45 });
  // A double tap counts once. A separate, intentional uncheck is valid
  // after the 350ms duplicate-tap guard and before the first-practice fold.
  await page.waitForTimeout(400);
  await expect(
    page.getByRole("button", { name: "수정된 습관 실천 취소", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("button", { name: "수정된 습관 실천 취소", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "수정된 습관 실천하기", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("heading", { name: "수정된 습관", exact: true }).click();
  const record = await openRecord(page);
  await record.getByRole("textbox").fill("회귀 확인 메모");
  await record.getByRole("button", { name: "실천 완료", exact: true }).click();
  await record.getByRole("button", { name: "실천 완료하기", exact: true }).click();
  await backHome(page);
  await page
    .getByRole("button", { name: "다크 모드로 전환", exact: true })
    .click();
  await page.reload();
  await page.getByRole("tab", { name: /전체/ }).click();
  await page.locator(".normal-done-toggle").click();
  const card = page.locator(".habit-card").filter({
    has: page.getByRole("heading", { name: "수정된 습관", exact: true }),
  });
  await expect(card).toContainText("회귀 확인 메모");
  await expect(card.locator(".daily-check")).toHaveAttribute("aria-pressed","true");
  await expect(card).toContainText("23:59");
  await expect(
    page.getByRole("button", { name: "라이트 모드로 전환", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^수정된 습관, .*기록 상세 열기$/ }).click();
  await page.getByRole("button", { name: "습관 설정", exact: true }).click();
  await expect(page.getByRole("switch", { name: "루틴 알림" })).toHaveCount(0);
  await page
    .getByRole("button", { name: "이 습관 삭제하기", exact: true })
    .click();
  const deleteConfirmation = page.getByRole("dialog", { name: "이 습관을 삭제할까요?" });
  await expect(deleteConfirmation).toBeVisible();
  await expect(deleteConfirmation).toContainText("지난 실천 기록은 그대로 남아요.");
  await deleteConfirmation.getByRole("button", { name: "삭제하기" }).click();
  await expect(
    page.getByRole("dialog", { name: "습관 수정하기" }),
  ).not.toBeVisible();
  await expect(
    page.getByRole("heading", { name: "수정된 습관", exact: true }),
  ).not.toBeVisible();
  await page.reload();
  await page.getByRole("tab", { name: /전체/ }).click();
  await expect(
    page.getByRole("heading", { name: "수정된 습관", exact: true }),
  ).not.toBeVisible();
});

test("guest IndexedDB open failure keeps explicit legacy original rescue and login available", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  const raw = {
    byeolharu_v1_habits: '[{"title":"보존해야 할 원문"}]',
    byeolharu_v1_history: '{"2026-01-01":["손상된 원문도 그대로"]}',
    byeolharu_v1_day: "2026-01-01",
    byeolharu_v1_theme: "light",
  };
  await page.addInitScript((data) => {
    Object.entries(data).forEach(([key, value]) => localStorage.setItem(key, value));
    localStorage.setItem("unrelated-private-key", "not a habit backup");
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name, version) {
      if (name === "byeolharu-v2") throw new DOMException("synthetic IndexedDB outage", "UnknownError");
      return open.call(this, name, version);
    };
  }, raw);
  await page.goto("/");
  // The loader must offer a usable recovery entry before the account modal.
  const loader = page.getByRole("region", { name: "별하루 기록 준비", exact: true });
  await expect(loader.getByRole("heading", { name: "기기 기록을 확인해 주세요", exact: true })).toBeVisible();
  await loader.getByRole("button", { name: "데이터 관리", exact: true }).click({ trial: true });
  await loader.getByRole("button", { name: "계정 및 데이터 관리" }).click();
  // The full-screen recovery controls remain mounted beneath the native dialog.
  // All account actions must target the active dialog, not the inert background.
  const hub = page.getByRole("dialog", { name: "내 계정", exact: true });
  const login = page.getByRole("dialog", { name: "로그인", exact: true });
  const records = page.getByRole("dialog", { name: "데이터 관리", exact: true });
  await expect(hub.getByText("기기 기록 확인 필요", { exact: true })).toBeVisible();
  await hub.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(login.getByRole("button", { name: "로그인", exact: true })).toBeVisible();
  await login.getByRole("button", { name: "내 계정으로" }).click();
  await hub.getByRole("button", { name: "데이터 관리", exact: true }).click();
  await expect(records.getByRole("button", { name: "기록 백업 내려받기", exact: true })).toBeDisabled();
  const rescue = records.getByRole("button", { name: "이전 기록 원문 백업", exact: true });
  await expect(rescue).toBeEnabled();
  expect(await rescue.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  expect(await page.locator(".account-screen-body").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  const downloadEvent = page.waitForEvent("download");
  await rescue.click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toMatch(/^byeolharu-legacy-original-/);
  const exported = JSON.parse(await readFile((await download.path())!, "utf8"));
  expect(exported.raw).toEqual(raw);
  expect(exported.format).toBeUndefined();
  expect(await page.evaluate(keys => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])), Object.keys(raw))).toEqual(raw);

  // A successfully authenticated member's failed initialization is not a
  // guest recovery scope. Use only synthetic Auth responses; no live account.
  const uid = "ba7e56c7-78fa-4f5e-9482-a9b4bdf90003";
  const expiry = Math.floor(Date.now() / 1000) + 3600;
  const member = { id: uid, aud: "authenticated", role: "authenticated",
    email: "recovery-test@example.invalid", email_confirmed_at: "2026-01-01T00:00:00Z",
    created_at: "2026-01-01T00:00:00Z", app_metadata: {}, user_metadata: {} };
  const jwt = [Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify({ sub: uid, exp: expiry, aud: "authenticated" })).toString("base64url"),
    "synthetic-signature"].join(".");
  await page.route("http://127.0.0.1:54321/**", route => {
    const req = route.request();
    const headers = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": req.headers()["access-control-request-headers"] ?? "*", "content-type": "application/json" };
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const path = new URL(req.url()).pathname;
    if (path === "/auth/v1/token") return route.fulfill({ status: 200, headers, json: {
      access_token: jwt, refresh_token: "synthetic-refresh", expires_in: 3600,
      expires_at: expiry, token_type: "bearer", user: member,
    } });
    if (path === "/auth/v1/user") return route.fulfill({ status: 200, headers, json: member });
    return route.abort();
  });
  await records.getByRole("button", { name: "내 계정으로" }).click();
  await hub.getByRole("button", { name: "로그인", exact: true }).click();
  await login.getByLabel("이메일", { exact: true }).fill(member.email);
  await login.getByLabel("비밀번호", { exact: true }).fill("Synthetic-Only-123!");
  await login.getByRole("button", { name: "로그인", exact: true }).click();
  await page.waitForFunction(id => localStorage.getItem("byeolharu_verified_user") === id, uid);
  await expect(hub.getByText("기기 기록 확인 필요", { exact: true })).toBeVisible();
  await hub.getByRole("button", { name: "데이터 관리", exact: true }).click();
  await expect(records.getByRole("button", { name: "기록 백업 내려받기", exact: true })).toBeDisabled();
  await expect(rescue).toHaveCount(0);
  expect(await page.evaluate(keys => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])), Object.keys(raw))).toEqual(raw);
});

test.describe("05:00 record-day boundary", () => {
  test.use({ timezoneId: "Asia/Seoul" });
  test("keeps the prior day's night routine after midnight and renders a new day at 05:00", async ({ page }) => {
    const habit = { id:"late-reading", title:"늦은 독서", icon:"📚", timeGroup:"night",
      scheduledTime:"01:00", alarmEnabled:false, completed:false, rating:0, memo:"" };
    await page.addInitScript(habit => {
      if (localStorage.getItem("day-boundary-fixture")) return;
      localStorage.setItem("day-boundary-fixture","1");
      localStorage.setItem("byeolharu_v1_day","2026-11-30");
      localStorage.setItem("byeolharu_v1_habits",JSON.stringify([habit]));
    },habit);
    await page.clock.setFixedTime(new Date("2026-11-30T23:59:00+09:00"));
    await openHome(page);
    const date = page.locator(".home-date");
    await expect(date).toContainText("11월 30일");
    await expect(page.getByRole("heading",{name:"늦은 독서",exact:true})).toBeVisible();
    await page.clock.setFixedTime(new Date("2026-12-01T01:00:00+09:00"));
    await expect(page.getByText("하루를 마무리하는 시간이에요.")).toBeVisible();
    await expect(date).toContainText("11월 30일");
    await page.getByRole("button",{name:"늦은 독서 실천하기"}).click();
    await expect(page.locator(".completion-metric .metric-value")).toHaveText("1/ 1");
    await page.clock.setFixedTime(new Date("2026-12-01T05:00:00+09:00"));
    await expect(date).toContainText("12월 1일");
    await expect(page.getByText("하루를 마무리하는 시간이에요.")).toHaveCount(0);
    await page.getByRole("tab",{name:/전체/}).click();
    await expect(page.locator(".completion-metric .metric-value")).toHaveText("0/ 1");
  });
});
