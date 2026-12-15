/** Execute the exact detached bundles at the same secure origin as the Android
 * WebView, using synthetic state. Android receiver/OS delivery is separate. */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const origin="https://localhost";
const memberId="8fd494cf-00e6-47a3-8c2b-a87a96000001";
const habitId="8fd494cf-00e6-47a3-8c2b-a87a96000002";
const scope="member:"+memberId;
const opt="byeolharu_android_guest_reminders_optin_v1";

async function getState(page) {
  return page.evaluate(scope=>new Promise((resolve,reject)=>{
    const open=indexedDB.open("byeolharu-v2",1);
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction("scopes","readonly"),get=tx.objectStore("scopes").get(scope);
      get.onsuccess=()=>resolve(get.result);get.onerror=()=>reject(get.error);tx.oncomplete=()=>db.close();
    };
  }),scope);
}
export async function assertOfflineMaintenance(browser) {
  const page=await browser.newPage({timezoneId:"Asia/Seoul"});
  const external=[],errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  try {
    await page.route("**/*",route=>{
      if(route.request().url()===origin+"/")return route.fulfill({contentType:"text/html",body:"<!doctype html><html><body></body></html>"});
      external.push(route.request().url());return route.abort();
    });
    await page.clock.setFixedTime(new Date("2026-11-29T20:00:01Z")); // Seoul record cutoff (05:00), Monday
    await page.goto(origin+"/");
    await page.evaluate(async ({memberId,habitId,scope,opt})=>{
      localStorage.setItem("byeolharu_android_auth_v1",JSON.stringify({user:{id:memberId,email_confirmed_at:"2025-01-01"},expires_at:1,
        access_token:"synthetic",refresh_token:"synthetic"}));
      localStorage.setItem("byeolharu_verified_user",memberId);
      localStorage.setItem(opt,"1");
      const day="2026-11-29",definition={title:"새 날짜 독서",icon:"📚",timeGroup:"morning",scheduledTime:"08:00",alarmEnabled:true,position:0};
      const rows=[
        {key:"habits::"+habitId,kind:"habits",id:habitId,day:"",data:definition,version:1,deleted:false},
        {key:"days:"+day+":"+day,kind:"days",id:day,day,data:{timezone:"Asia/Seoul"},version:1,deleted:false},
        {key:"habit_entries:"+day+":"+habitId,kind:"habit_entries",id:habitId,day,data:{...definition,completed:true,rating:4,memo:"이전 날짜 기록"},version:1,deleted:false},
      ];
      await new Promise((resolve,reject)=>{
        const open=indexedDB.open("byeolharu-v2",1);
        open.onupgradeneeded=()=>{open.result.createObjectStore("scopes");open.result.createObjectStore("backups");};
        open.onerror=()=>reject(open.error);
        open.onsuccess=()=>{
          const db=open.result,tx=db.transaction("scopes","readwrite");
          tx.objectStore("scopes").put({entities:Object.fromEntries(rows.map(r=>[r.key,r])),outbox:[],conflicts:[],cursor:1,hydrated:true,timezone:"Asia/Seoul"},scope);
          tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);
        };
      });
      window.ByeolharuMaintenanceGate={allowed:()=>true,widgetAllowed:()=>true};
    },{memberId,habitId,scope,opt});
    await page.addScriptTag({content:readFileSync(new URL("../www-packaged-guest/offline-maintenance-runtime.js",import.meta.url),"utf8")});
    await page.evaluate(()=>window.__byeolharuMaintenanceStart(Date.now()+6500,true,true,true,false));
    await page.waitForFunction(()=>Boolean(window.__byeolharuMaintenanceResult),null,{timeout:8000});
    const result=JSON.parse(await page.evaluate(()=>JSON.stringify(window.__byeolharuMaintenanceResult)));
    assert.equal(result.status,"ready");
    assert.equal(result.nextAt,Date.parse("2026-11-30T20:00:00Z"));
    assert.equal(result.summary.rows[0].completed,false);
    assert.match(result.summary.rows[0].actionKey,/^[0-9a-f-]{36}$/);
    assert.equal(result.reminders.notifications.length,8);
    assert.equal(result.reminders.notifications[0].schedule.at,"2026-11-29T23:00:00.000Z");
    const seeded=await getState(page);
    assert.equal(seeded.outbox.length,1);
    assert.equal(seeded.entities["habit_entries:2026-11-29:"+habitId].data.memo,"이전 날짜 기록");
    assert.equal(seeded.entities["habit_entries:2026-11-30:"+habitId].data.rating,0);
    // Pretend native never received the first result. A new renderer must
    // discover the same durable queue even though ensureDay is now a no-op.
    await page.goto(origin+"/");
    await page.evaluate(()=>{window.ByeolharuMaintenanceGate={allowed:()=>true,widgetAllowed:()=>true};});
    await page.addScriptTag({content:readFileSync(new URL("../www-packaged-guest/offline-maintenance-runtime.js",import.meta.url),"utf8")});
    await page.evaluate(()=>window.__byeolharuMaintenanceStart(Date.now()+6500,true,true,true,false));
    await page.waitForFunction(()=>Boolean(window.__byeolharuMaintenanceResult),null,{timeout:8000});
    const recovered=await page.evaluate(()=>window.__byeolharuMaintenanceResult);
    assert.equal(recovered.status,"ready");
    assert.equal(result.backupNewWork,true);
    assert.equal(recovered.backupPending,true);
    assert.equal(recovered.backupNewWork,undefined);
    assert.deepEqual(await getState(page),seeded);
    assert.equal(recovered.summary.rows[0].actionKey,result.summary.rows[0].actionKey);
    console.log("PASS: exact maintenance bundle recovers a dropped native handoff without re-seeding or changing operation IDs");
    // The cold practice runtime must accept the newly issued opaque key.
    // Opt out of alarms here; this smoke verifies the original record path,
    // not a simulated native reservation inventory.
    await page.evaluate(opt=>{localStorage.setItem(opt,"0");window.ByeolharuColdGate={allowed:()=>true};},opt);
    await page.addScriptTag({content:readFileSync(new URL("../www-packaged-guest/widget-cold-runtime.js",import.meta.url),"utf8")});
    await page.evaluate(key=>window.__byeolharuColdStart(key,Date.now()+6500,Date.now()+6000),result.summary.rows[0].actionKey);
    await page.waitForFunction(()=>Boolean(window.__byeolharuColdResult),null,{timeout:8000});
    assert.equal(await page.evaluate(()=>window.__byeolharuColdResult.status),"saved");
    const saved=await getState(page);
    assert.equal(saved.outbox.length,2);
    assert.equal(saved.entities["habit_entries:2026-11-30:"+habitId].data.completed,true);
    assert.equal(saved.entities["habit_entries:2026-11-30:"+habitId].data.rating,0);
    assert.equal(saved.entities["habit_entries:2026-11-29:"+habitId].data.rating,4);
    assert.deepEqual(errors,[]);
    assert.deepEqual(external,[]);
    console.log("PASS: detached packaged maintenance at member 05:00 cutoff opens expired local identity, seeds once, renews plan and issues a working cold widget key without network");
    // The same durable operations from the two detached offline paths must
    // reach the real packaged backup SDK unchanged. All HTTP is synthetic.
    const backup=new URL("../www-packaged-guest/background-backup-runtime.js",import.meta.url);
    const {backgroundBackup} = JSON.parse(readFileSync(new URL("../www-packaged-guest/build-info.json",import.meta.url),"utf8"));
    assert.equal(existsSync(backup), backgroundBackup !== "disabled", "Packaged backup runtime must match declared capability");
    if(existsSync(backup)){
      const {supabaseUrl}=JSON.parse(readFileSync(new URL("../public-auth-config.json",import.meta.url),"utf8"));
      const calls=[],ids=[];
      let loseFinal=true;
      await page.unroute("**/*");
      await page.route("**/*",async route=>{
        const request=route.request(),target=new URL(request.url()),method=request.method();
        if(request.url()===origin+"/")return route.fulfill({contentType:"text/html",body:"<!doctype html><html><body></body></html>"});
        if(target.origin!==supabaseUrl){external.push(request.url());return route.abort();}
        const headers={"access-control-allow-origin":origin,"access-control-allow-methods":"GET,POST,OPTIONS",
          "access-control-allow-headers":request.headers()["access-control-request-headers"]??"*"};
        if(method==="OPTIONS")return route.fulfill({status:204,headers});
        calls.push({path:target.pathname,bearer:request.headers().authorization});
        let payload;
        if(target.pathname==="/auth/v1/user"&&method==="GET")payload={id:memberId,email_confirmed_at:"2025-01-01"};
        else if(target.pathname.endsWith("/initialize_profile")&&method==="POST")payload="Asia/Seoul";
        else if(target.pathname.endsWith("/pull_changes")&&method==="POST"){
          if(loseFinal&&ids.length===saved.outbox.length)return route.abort("failed");
          payload={entities:[],cursor:1,conflicts:[],snapshot:null,next_offset:null};
        }
        else if(target.pathname.endsWith("/apply_operation")&&method==="POST"){
          const op=request.postDataJSON().p_operation;
          ids.push(op.id);
          payload={status:"applied",entities:op.changes.map(c=>({...c,version:1})),revision:2};
        }else{external.push(request.url());return route.abort();}
        return route.fulfill({headers,contentType:"application/json",body:JSON.stringify(payload)});
      });
      await page.evaluate(()=>{
        const key="byeolharu_android_auth_v1",session=JSON.parse(localStorage.getItem(key));
        session.expires_at=Math.floor(Date.now()/1000)+3600;
        localStorage.setItem(key,JSON.stringify(session));
        window.ByeolharuBackgroundGate={allowed:()=>true,clearRejectedDisplay:()=>true};
      });
      const sessionBefore=await page.evaluate(()=>localStorage.getItem("byeolharu_android_auth_v1"));
      await page.addScriptTag({content:readFileSync(backup,"utf8")});
      await page.evaluate(()=>window.__byeolharuBackgroundStart(Date.now()+39000));
      await page.waitForFunction(()=>Boolean(window.__byeolharuBackgroundReport),null,{timeout:12000});
      assert.equal(await page.evaluate(()=>window.__byeolharuBackgroundReport.result),"retry");
      const acked=await getState(page);
      assert.equal(acked.outbox.length,0);
      assert.equal(acked.sync.finalPullPending,true);
      assert.notEqual(acked.sync.phase,"succeeded");
      assert.deepEqual(ids,saved.outbox.map(op=>op.id));
      loseFinal=false;
      const priorCalls=calls.length;
      await page.goto(origin+"/");
      await page.evaluate(()=>{window.ByeolharuBackgroundGate={allowed:()=>true,clearRejectedDisplay:()=>true};});
      await page.addScriptTag({content:readFileSync(backup,"utf8")});
      await page.evaluate(()=>window.__byeolharuBackgroundStart(Date.now()+39000));
      await page.waitForFunction(()=>Boolean(window.__byeolharuBackgroundReport),null,{timeout:12000});
      assert.deepEqual(await page.evaluate(()=>window.__byeolharuBackgroundReport),{result:"done",reason:"confirmed",requests:2});
      assert.deepEqual(calls.slice(priorCalls).map(c=>c.path),["/auth/v1/user","/rest/v1/rpc/pull_changes"]);
      assert.deepEqual(ids,saved.outbox.map(op=>op.id));
      assert.ok(calls.every(call=>call.bearer==="Bearer synthetic"));
      assert.equal(await page.evaluate(()=>localStorage.getItem("byeolharu_android_auth_v1")),sessionBefore);
      const backedUp=await getState(page);
      assert.equal(backedUp.outbox.length,0);
      assert.equal(backedUp.sync.phase,"succeeded");
      assert.equal(backedUp.sync.finalPullPending,undefined);
      assert.equal(backedUp.entities["habit_entries:2026-11-30:"+habitId].data.completed,true);
      assert.equal(backedUp.entities["habit_entries:2026-11-30:"+habitId].data.rating,0);
      assert.equal(backedUp.entities["habit_entries:2026-11-29:"+habitId].data.memo,"이전 날짜 기록");
      assert.deepEqual(external,[]);
      assert.deepEqual(errors,[]);
      console.log("PASS: actual packaged backup bundle recovers lost final pull in a new renderer without replay; retains original cutoff/widget IDs, history and session");
    }

  } finally { await page.close(); }
}


// Standalone Release smoke, also reused by the full Debug browser smoke.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || undefined });
  try { await assertOfflineMaintenance(browser); }
  finally { await browser.close(); }
}
