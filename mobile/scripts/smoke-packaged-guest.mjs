/**
 * Catch packaged Android guest-shell startup faults at runtime, not merely
 * whether esbuild emitted a nonempty JS asset. Loads exactly the packaged
 * HTML/CSS/JS via an isolated static origin in headless Chromium.
 */
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import { readFileSync, statSync, existsSync, writeFileSync } from "node:fs";
import { resolve, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { assertStoreEffects } from "./smoke-store-effects.mjs";
import { assertWrapupSettingsStable } from "./smoke-wrapup-settings.mjs";
import { assertOfflineIdentity, assertForegroundSync } from "./smoke-offline-identity.mjs";
import { assertOfflineMaintenance } from "./smoke-offline-maintenance.mjs";

const dir = resolve(fileURLToPath(new URL("../www-packaged-guest/", import.meta.url)));
let served = dir;
const mime = { ".js":"application/javascript", ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".svg":"image/svg+xml", ".png":"image/png", ".woff2":"font/woff2", ".webp":"image/webp", ".json":"application/json" };
const errors = [];
const requests = [];
const server = createServer((req,res)=>{
  try {
    const rel = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    if (rel === "/__wrapup_fixture__") {
      res.setHeader("Content-Type", mime[".html"]);
      res.end('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div></html>');
      return;
    }
    const abs = resolve(served,"."+rel,rel.endsWith("/")?"index.html":"");
    if (!(abs===served || abs.startsWith(served+sep)) || !existsSync(abs) || !statSync(abs).isFile()) {
      requests.push(rel);
      res.writeHead(404).end("Not Found");
      return;
    }
    res.setHeader("Content-Type",mime[extname(abs)]??"application/octet-stream");
    res.end(readFileSync(abs));
  } catch(e) { res.writeHead(500).end(String(e)); }
});
let browser;
try {
  await new Promise(resolveListen=>server.listen(0,"127.0.0.1",resolveListen));
  const port=server.address().port;
  browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH || undefined});
  const page = await browser.newPage({viewport:{width:393,height:852}, isMobile:true,hasTouch:true});
  page.on("pageerror",e=>errors.push("JS "+(e.stack??e.message)));
  page.on("console",m=>{if(m.type()==="error")errors.push("console "+m.text());});
  page.on("response",r=>{if(r.status()>=400)requests.push(r.status()+" "+r.url());});
  await page.goto("http://127.0.0.1:"+port+"/",{waitUntil:"domcontentloaded"});
  try {
    await page.locator(".byeolharu").first().waitFor({timeout:12000,state:"attached"});
    // The root can now mount with the truthful startup progress surface.
    // Measure the normal safe-viewport header only after local data is ready.
    await page.locator(".site-header").waitFor({timeout:12000,state:"visible"});
    assert.equal(await page.locator(".byeolharu").getAttribute("data-launch-surface"), "presentable");
  } catch(e) {
    await page.screenshot({path:resolve(dir,"startup-failure.png"),fullPage:true});
    const fallback=await page.locator("#byeolharu-root").innerText().catch(()=>"(root missing)");
    throw new Error("Packaged app did not reach usable local home. Root: "+fallback.slice(0,300)+"\nErrors: "+errors.join("\n")+"\nFailed resources: "+requests.join(", "));
  }
  // Native Android now insets the actual WebView viewport. In the browser
  // fallback that viewport has zero inset, so do not add dummy CSS padding.
  const header = await page.evaluate(() => {
    const el = document.querySelector(".site-header");
    const brand = document.querySelector(".site-header .brand");
    const root = document.querySelector(".byeolharu");
    return {
      height: el.getBoundingClientRect().height,
      topPadding: parseFloat(getComputedStyle(el).paddingTop),
      brandTop: brand.getBoundingClientRect().top,
      bottomPadding: parseFloat(getComputedStyle(root).paddingBottom)
    };
  });
  assert.equal(header.height,58,"Packaged Android uses the shared mobile header in its safe viewport");
  assert.equal(header.topPadding,0,"Native inset must not be added again via CSS");
  assert.ok(header.brandTop>=0,"Logo must remain inside the safe WebView viewport");
  assert.ok(header.bottomPadding>=16,"Scroll content needs footer breathing room");

  // The first-run preview is the sole exception to the unlocked-art rule.
  // Verify all three local Stage 4 thumbnails before choosing, then ensure
  // the actual saved collection starts at Stage 1, not the preview stage.
  const first = page.getByRole("dialog", { name: "나만의 별자리를 선택해요" });
  await first.waitFor({ state: "visible" });
  assert.ok((await first.innerText()).includes("작은 별빛에서 그림처럼 자라요."));
  assert.equal(await first.getByRole("button", {name:"선택한 별자리로 시작하기"}).isDisabled(), true);
  for (const [label, path] of [
    ["별빛 사슴", "/assets/home-constellation/stage-04.webp"],
    ["은하 고래", "/assets/constellation-collections/whale/home/stage-04.webp"],
    ["세계수", "/assets/constellation-collections/worldtree/home/stage-04.webp"],
  ]) {
    const option = first.getByRole("button", { name: label, exact: true });
    const img = option.locator("img");
    assert.equal(new URL(await img.getAttribute("src"), page.url()).pathname, path);
    await img.evaluate(el => el.decode());
    assert.equal(await img.evaluate(el => el.naturalWidth), 1950);
    assert.equal(await option.getAttribute("aria-pressed"), "false");
  }
  await first.getByRole("button", {name:"별빛 사슴", exact:true}).click();
  await first.getByRole("button", {name:"별빛 사슴으로 시작하기", exact:true}).click();
  await first.waitFor({state:"hidden"});
  console.log("PASS: first choice previews Stage 4 and starts at the actual Stage 1");

  // Unlike the Next.js website, this APK has no /_next/image server. Ensure
  // the exact local stage artwork loads in the bundled Android WebView.
  await page.getByRole("button",{name:/나의 별자리 STAGE 1/}).click();
  const growthImage=page.getByRole("dialog",{name:"나의 별자리"}).locator("[data-constellation-stage='1'] img").first();
  await growthImage.waitFor({state:"visible",timeout:10000});
  await page.waitForFunction(() => {
    const img=document.querySelector("dialog [data-constellation-stage='1'] img");
    return img instanceof HTMLImageElement && img.complete && img.naturalWidth>0;
  },null,{timeout:15000});
  const src=await growthImage.getAttribute("src");
  assert.equal(new URL(src).pathname,"/assets/constellation/stage-01.webp","Android must use local artwork, not /_next/image");
  await page.getByRole("dialog",{name:"나의 별자리"}).getByRole("button",{name:"별빛 카드 만들기"}).click();
  const shareArt=page.getByRole("dialog",{name:"별빛 카드"}).locator("[data-constellation-stage='1'] img");
  await shareArt.waitFor({state:"visible",timeout:10000});
  await page.waitForFunction(() => {
    const img=document.querySelector(".starlight-share-card [data-constellation-stage='1'] img");
    return img instanceof HTMLImageElement && img.complete && img.naturalWidth>0;
  },null,{timeout:15000});
  // The packaged renderer must produce real PNG bytes using only the local
  // bundle, regardless of Internet access. Browser transport is exercised
  // here; actual native MediaStore publication is a separate device gate.
  const externalRequests = [];
  const localOrigin = `http://127.0.0.1:${port}/`;
  const localOnly = async route => {
    const url = route.request().url();
    if (url.startsWith(localOrigin) || url.startsWith("data:") || url.startsWith("blob:")) await route.continue();
    else { externalRequests.push(url); await route.abort(); }
  };
  await page.route("**/*", localOnly);
  try {
    const downloaded = page.waitForEvent("download", {timeout:90000});
    await page.getByRole("dialog",{name:"별빛 카드"}).getByRole("button",{name:"이미지 저장"}).click();
    const png = await downloaded;
    assert.equal(png.suggestedFilename(), "byeolharu-starlight-stage-1.png");
    const bytes = readFileSync(await png.path());
    assert.deepEqual([...bytes.subarray(0,8)], [137,80,78,71,13,10,26,10]);
    assert.equal(bytes.toString("ascii",12,16),"IHDR");
    assert.equal(bytes.readUInt32BE(16),1080);
    assert.equal(bytes.readUInt32BE(20),1350);
    assert.ok(bytes.length > 20000, "PNG contains the rendered card");
    assert.deepEqual(externalRequests, [], "Card PNG must not require Internet access");
  } finally {
    await page.unroute("**/*", localOnly);
  }
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.getByRole("dialog",{name:"별빛 카드"}).waitFor({state:"hidden",timeout:5000});

  // Verify the third, approved collection is usable from the local bundle,
  // not just listed by the catalog. Restore the classic selection afterward.
  await page.route("**/*", localOnly);
  try {
    const hero = page.getByRole("button", { name: /나의 별자리 STAGE 1/ });
    await hero.click();
    const growth = page.getByRole("dialog", { name: "나의 별자리" });
    await growth.getByRole("button", { name: /컬렉션 보기/ }).click();
    const gallery = page.getByRole("dialog", { name: "별빛 컬렉션" });
    const treeChoice = gallery.getByRole("button", { name: "세계수", exact: true });
    await treeChoice.waitFor({ state: "visible" });
    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll(".constellation-collection-tile img")];
      return images.length === 3 && images.every(img => img.complete && img.naturalWidth === 1950 && img.naturalHeight === 850);
    });
    assert.equal(new URL(await treeChoice.locator("img").getAttribute("src"), localOrigin).pathname,
      "/assets/constellation-collections/worldtree/home/stage-01.webp");
    await treeChoice.click();
    const confirm = page.getByRole("dialog", { name: /로 변경할까요\?$/ });
    assert.equal(await confirm.locator("img").getAttribute("src"), "/assets/constellation-collections/worldtree/home/stage-01.webp");
    await confirm.getByRole("button", { name: "취소", exact: true }).click();
    await treeChoice.waitFor({ state: "visible" });
    await treeChoice.click();
    await confirm.getByRole("button", { name: "변경하기", exact: true }).click();
    await growth.waitFor({ state: "visible" });
    const treeArt = growth.locator("[data-constellation-stage='1'] img").first();
    await page.waitForFunction(() => {
      const img = document.querySelector("dialog [data-constellation-stage='1'] img");
      return img instanceof HTMLImageElement && img.complete && img.naturalWidth === 1024
        && img.src.includes("/worldtree/portraits/stage-01.webp");
    });
    assert.equal(new URL(await treeArt.getAttribute("src")).pathname,
      "/assets/constellation-collections/worldtree/portraits/stage-01.webp");
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => {
      const img = document.querySelector(".starlit-hero img");
      return img instanceof HTMLImageElement && img.complete && img.naturalWidth === 1950
        && img.src.includes("/worldtree/home/stage-01.webp");
    });
    await page.reload();
    await hero.waitFor({ state: "visible" });
    assert.equal(new URL(await hero.locator("img").getAttribute("src"), localOrigin).pathname,
      "/assets/constellation-collections/worldtree/home/stage-01.webp");
    await hero.click();
    await growth.getByRole("button", { name: /컬렉션 보기/ }).click();
    assert.equal(await gallery.getByRole("button", { name: "세계수", exact: true }).getAttribute("aria-pressed"), "true");
    await gallery.getByRole("button", { name: "별빛 사슴", exact: true }).click();
    await confirm.getByRole("button", { name: "변경하기", exact: true }).click();
    await confirm.waitFor({ state: "hidden" });
    await growth.getByRole("button", { name: "별빛 사슴, 컬렉션 보기" }).waitFor({ state: "visible" });
    await page.keyboard.press("Escape");
    await growth.waitFor({ state: "hidden" });
    console.log("PASS: packaged collection gallery uses local thumbnails, applies worldtree and persists its selection");
  } finally {
    await page.unroute("**/*", localOnly);
  }

  // Exercise Android login/signup entry points without submitting credentials.
  await page.getByRole("button",{name:"계정 및 데이터 관리"}).click();
  await page.getByRole("dialog",{name:"내 계정"}).getByRole("button",{name:"로그인",exact:true}).click();
  await page.getByRole("dialog",{name:"로그인"}).getByRole("textbox",{name:"이메일"}).waitFor({state:"visible"});
  await page.getByRole("dialog",{name:"로그인"}).getByRole("button",{name:"회원가입",exact:true}).click();
  const signup=page.getByRole("dialog",{name:"회원가입"});
  await signup.getByRole("button",{name:"이메일로 회원가입"}).waitFor({state:"visible"});
  assert.ok((await signup.innerText()).includes("웹 브라우저에서 인증"));
  await page.keyboard.press("Escape");
  await signup.waitFor({state:"hidden"});
  // Account modal first navigates back to its hub, then closes.
  await page.keyboard.press("Escape");
  await page.getByRole("dialog",{name:"내 계정"}).waitFor({state:"hidden"});

  // Reproduce the user's second screenshot: open the habit editor and scroll
  // to the bottom. The dialog background must be opaque and reach viewport
  // bottom so the underlying routine tabs never show below the actions.
  await page.locator(".add-button").first().click();
  const dialog=page.locator("dialog.modal:has(.habit-editor-form)");
  await dialog.waitFor({state:"visible",timeout:5000});
  // The shared modal has a 180ms translateY entrance animation. A geometry
  // assertion during that animation measures the sheet ~7px below the edge
  // even though it correctly lands flush after animation completion.
  await dialog.evaluate(async el => {
    await Promise.all(el.getAnimations().map(animation => animation.finished.catch(() => {})));
    el.scrollTop=el.scrollHeight;
  });
  const layout=await page.evaluate(() => {
    const sheet=document.querySelector("dialog.modal:has(.habit-editor-form)");
    const footer=sheet.querySelector(".habit-editor-footer");
    const bounds=sheet.getBoundingClientRect();
    const footerBounds=footer.getBoundingClientRect();
    return {
      viewportBottom:window.innerHeight,
      dialogBottom:bounds.bottom,
      footerBottom:footerBounds.bottom,
      sheetBackground:getComputedStyle(sheet).backgroundColor,
      footerBackground:getComputedStyle(footer).backgroundColor,
    };
  });
  assert.ok(Math.abs(layout.viewportBottom-layout.dialogBottom)<2,
    "Habit editor must reach the viewport bottom: "+JSON.stringify(layout));
  assert.ok(layout.footerBottom<=layout.dialogBottom+1,
    "Sticky actions must remain inside the opaque editor sheet: "+JSON.stringify(layout));
  assert.notEqual(layout.sheetBackground,"rgba(0, 0, 0, 0)",
    "Habit editor sheet cannot be transparent");
  assert.notEqual(layout.footerBackground,"rgba(0, 0, 0, 0)",
    "Sticky action footer cannot be transparent");
  // Use the shipping bundle and the same guest database across a cold reload.
  await dialog.getByPlaceholder("예: 하루 10분 책 읽기").fill("산책 연습");
  await dialog.getByRole("button",{name:"더 많은 템플릿 보기",exact:true}).click();
  await dialog.getByRole("button",{name:"운동",exact:true}).click();
  await dialog.getByRole("button",{name:"러닝 20분 템플릿",exact:true}).click();
  assert.equal(await dialog.getByRole("button",{name:"주간 목표",exact:true}).getAttribute("aria-pressed"),"true");
  assert.equal(await dialog.getByLabel("주간 횟수").inputValue(),"3");
  assert.equal(await dialog.getByLabel("하루 한 번만 인정").isChecked(),true);
  await dialog.getByRole("button",{name:"새 습관 추가하기",exact:true}).click();
  await dialog.waitFor({state:"detached",timeout:8000});
  await page.getByRole("tab",{name:"전체",exact:true}).click();
  await page.getByRole("button",{name:"산책 연습 실천하기",exact:true}).click();
  const undo=page.getByRole("button",{name:"산책 연습 오늘 기록 취소",exact:true});
  const fold=page.getByRole("button",{name:"오늘 실천한 습관 1개",exact:true});
  await fold.waitFor({timeout:8000});
  assert.equal(await fold.getAttribute("aria-expanded"),"false");
  await page.reload({waitUntil:"domcontentloaded"});
  await page.getByRole("tab",{name:"전체",exact:true}).click();
  await fold.waitFor({timeout:8000});
  assert.equal(await fold.getAttribute("aria-expanded"),"false");
  assert.equal(await undo.count(),0);
  await fold.click();
  await undo.waitFor({timeout:8000});
  assert.equal(await page.locator(".wh-card .wh-name b").innerText(),"1");
  // The native alarm switch only exists with a Capacitor bridge. Verify the
  // persisted template intent directly in this browser-based bundle smoke.
  const definition = await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open("byeolharu-v2");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction("scopes").objectStore("scopes").get("guest");
      read.onerror = () => reject(read.error);
      read.onsuccess = () => {
        const facts = Object.values(read.result.entities).flatMap(row => Object.values(row.data?.weeklyV1 ?? {}));
        resolve(facts.find(fact => fact.type === "define" && fact.settings.title === "산책 연습"));
      };
      db.close();
    };
  }));
  assert.deepEqual(definition.rule,{mode:"goal",n:3,once:true});
  assert.equal(definition.settings.anytime,true);
  assert.equal(definition.settings.alarmEnabled,false);
  console.log("PASS: weekly guest template, alarm opt-out and single check persist across a packaged reload");
  if(errors.length)throw new Error("Packaged app runtime exceptions: "+errors.join("\n")+"\nFailed resources: "+requests.join(", "));
  console.log("PASS: first-party guest UI mounted from packaged assets, no JS startup errors");
  if (JSON.parse(readFileSync(resolve(dir,"build-info.json"), "utf8")).variant === "debug") {
    await assertFreePackage(browser, localOrigin);
    // Exercise the previous mock purchase and stage controls without ever
    // copying a preview into the normal directory consumed by Capacitor.
    execFileSync(process.execPath, [fileURLToPath(new URL("./build-packaged-guest.mjs", import.meta.url)), "--store-preview"], {
      env: { ...process.env, BYEOLHARU_POC_PACKAGED_GUEST: "1" }, stdio: "inherit",
    });
    served = resolve(dir, "../dist/store-preview");
    try { await assertStoreEffects(browser, localOrigin); } finally { served = dir; }
  }
  // A fatal bundle must mark the *rendered* recovery surface for native
  // launch release, not just set a global error flag. Isolated page, no data.
  const brokenPage = await browser.newPage({viewport:{width:393,height:852},colorScheme:"dark"});
  try {
    await brokenPage.route("**/app.js", route => route.fulfill({
      contentType:"application/javascript", body:"throw new Error('synthetic startup failure');",
    }));
    await brokenPage.goto(localOrigin, {waitUntil:"domcontentloaded"});
    const recovery = brokenPage.locator("#byeolharu-startup-error");
    await recovery.getByText("별하루 실행에 문제가 생겼어요.").waitFor({state:"visible"});
    assert.equal(await brokenPage.locator(".byeolharu[data-launch-surface]").count(),0);
    assert.equal(await recovery.getByText(/앱 데이터를 삭제하거나 재설치하지 마세요/).count(),1);
    console.log("PASS: broken bundled script exposes a committed recovery surface");
  } finally { await brokenPage.close(); }
  await assertOfflineIdentity(browser, "http://127.0.0.1:"+port);
  await assertForegroundSync(browser, "http://127.0.0.1:"+port);
  await assertOfflineMaintenance(browser);
  await assertWrapupSettingsStable(browser, "http://127.0.0.1:"+port);
} finally {
  if(browser)await browser.close();
  await new Promise(ok=>server.close(ok));
}

async function assertFreePackage(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 360, height: 780 }, isMobile: true });
  const button = name => page.getByRole("button", { name, exact: true });
  const absent = async () => {
    assert.equal(await page.locator(".home-store, .in-entry, .insights, .fx-sheet, .store-root").count(), 0);
    assert.equal(await page.getByRole("button", { name: /별빛 스토어|상세 분석|플러스|결제|구매 복원/ }).count(), 0);
  };
  const faults = [];
  page.on("pageerror", error => faults.push(error.message));
  page.setDefaultTimeout(8000);
  try {
    await page.route("**/*", route => route.request().url().startsWith(origin) ? route.continue() : route.abort());
    await page.addInitScript(() => {
      window.androidBridge = { postMessage() {} };
      localStorage.setItem("byeolharu_play_effect_v1", "aurora");
    });
    await page.goto(origin);
    await button("별빛 사슴").click();
    await button("별빛 사슴으로 시작하기").click();
    await button("새 습관 추가").waitFor();
    await absent();
    await button("계정 및 데이터 관리").click();
    const account = page.getByRole("dialog", { name: "내 계정" });
    await account.waitFor();
    await absent();
    await account.getByRole("button", { name: "닫기", exact: true }).click();
    await account.waitFor({ state: "detached" });
    for (let i = 1; i <= 6; i++) {
      await button("새 습관 추가").click();
      const editor = page.locator("dialog.modal:has(.habit-editor-form)");
      await editor.getByPlaceholder("예: 하루 10분 책 읽기").fill("무료 습관 " + i);
      await editor.getByRole("button", { name: "새 습관 추가하기" }).click();
      await editor.waitFor({ state: "detached" });
    }
    await page.locator("#home-review").click();
    await page.locator('#tab-matrix[aria-selected="true"]').waitFor();
    const notice = page.locator(".main-container > .toast");
    await notice.waitFor();
    const scene = page.locator("footer.closing-footer");
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const box = await notice.boundingBox();
    assert.ok(box.y + box.height < (await scene.boundingBox()).y, "Add notice overlaps the calendar footer");
    await page.reload();
    await page.getByRole("tab", { name: "전체", exact: true }).click();
    await page.getByText("무료 습관 6", { exact: true }).first().waitFor();
    assert.equal(await page.locator(".fx-sky, .fx-burst").count(), 0);
    assert.ok(await page.locator(".check-sparkles").count() >= 6);
    await page.locator("#home-review").click();
    for (const name of ["달력", "습관", "보관함"]) {
      const tab = page.getByRole("tab", { name, exact: true });
      await tab.click();
      await page.locator('.review-nav [aria-selected="true"]').filter({ hasText: name }).waitFor();
      await absent();
    }
    assert.deepEqual(faults, []);
    console.log("PASS: free home/account/review, six habits persist with basic sparkles and no store");
  } finally { await page.close(); }
}
