/** Browser smoke of the exact Android JS bundle with isolated synthetic
 * caches and blocked/held network. Not an OS/WebView or real Auth test.
 */
import assert from "node:assert/strict";

const memberId = "ba7e56c7-78fa-4f5e-9482-a9b4bdf90001";
const habitId = "ba7e56c7-78fa-4f5e-9482-a9b4bdf90002";
const title = "오프라인 회원 독서";
const scope = "member:" + memberId;
const authKey = "byeolharu_android_auth_v1";
const marker = "byeolharu_verified_user";

const memberCard = page => page.getByRole("heading", {name:title,exact:true});
async function recordPractice(page, memo) {
  const heading=memberCard(page);
  if (!await heading.isVisible()) await page.locator(".normal-done-toggle").click();
  await heading.click();
  await page.locator(".hd-edit").click();
  const detail=page.locator("dialog.record-sheet");
  assert.equal(await detail.getByRole("button",{name:/[1-5]점/}).count(),0);
  await detail.getByRole("textbox",{name:"메모 (선택)"}).fill(memo);
  const practice = detail.getByRole("button", {name:"실천 완료", exact:true});
  if (await practice.getAttribute("aria-pressed") !== "true") await practice.click();
  await detail.getByRole("button",{name:/^(수정 완료|실천 완료하기)$/}).click();
  await detail.waitFor({state:"detached",timeout:8000});
  await page.locator("#weekly-reflection-back").click();
}

async function seed(page, origin, expired, hydrated = true) {
  await page.goto(origin + "/__wrapup_fixture__");
  await page.evaluate(async ({memberId,habitId,title,scope,authKey,marker,expired,hydrated}) => {
    localStorage.setItem(authKey,JSON.stringify({
      access_token:"synthetic-not-a-server-credential",refresh_token:"synthetic-refresh",
      expires_at:expired?1:Math.floor(Date.now()/1000)+3600,
      token_type:"bearer",user:{id:memberId,email:"offline@example.invalid",email_confirmed_at:"2025-01-01"}
    }));
    localStorage.setItem(marker,memberId);
    const day = "2025-01-01";
    const definition = {title,icon:"📚",timeGroup:"night",scheduledTime:null,alarmEnabled:false,position:0};
    const rows = [
      {key:"habits::"+habitId,kind:"habits",id:habitId,day:"",data:definition,version:1,deleted:false},
      {key:"days:"+day+":"+day,kind:"days",id:day,day,data:{timezone:"Asia/Seoul"},version:1,deleted:false},
      {key:"habit_entries:"+day+":"+habitId,kind:"habit_entries",id:habitId,day,data:{...definition,completed:true,rating:3,memo:"과거 기록"},version:1,deleted:false},
    ];
    await new Promise((resolve,reject)=>{
      const open=indexedDB.open("byeolharu-v2",1);
      open.onupgradeneeded=()=>{open.result.createObjectStore("scopes");open.result.createObjectStore("backups");};
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction("scopes","readwrite");
        tx.objectStore("scopes").put({entities:hydrated ? Object.fromEntries(rows.map(row=>[row.key,row])) : {},
          outbox:[],conflicts:[],cursor:hydrated ? 1 : 0,hydrated,timezone:"Asia/Seoul"},scope);
        tx.oncomplete=()=>{db.close();resolve();};
        tx.onerror=()=>{db.close();reject(tx.error);};
      };
    });
  },{memberId,habitId,title,scope,authKey,marker,expired,hydrated});
}

async function readState(page) {
  return page.evaluate(scope=>new Promise((resolve,reject)=>{
    const open=indexedDB.open("byeolharu-v2",1);
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction("scopes","readonly"),get=tx.objectStore("scopes").get(scope);
      get.onsuccess=()=>resolve(get.result);get.onerror=()=>reject(get.error);tx.oncomplete=()=>db.close();
    };
  }),scope);
}
function entries(state) {
  return Object.values(state.entities).filter(row=>row.kind==="habit_entries").sort((a,b)=>a.day.localeCompare(b.day));
}

export async function assertOfflineIdentity(browser, origin) {
  {
    const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
    const errors=[], remote=[];
    page.on("pageerror",e=>errors.push(e.message));
    try {
      // Never reach the actual configured cloud; this is a synthetic cache.
      await page.route("**/*",route=>{
        if(route.request().url().startsWith(origin+"/"))return route.continue();
        remote.push(route.request().url());return route.abort();
      });
      await seed(page,origin,true);
      await page.addInitScript(()=>Object.defineProperty(navigator,"onLine",{get:()=>false}));
      await page.goto(origin+"/",{waitUntil:"domcontentloaded"});
      const heading=memberCard(page);
      await heading.waitFor({timeout:8000});
      await recordPractice(page,"첫 실천");
      await page.waitForFunction(({scope,habitId})=>new Promise(resolve=>{
        const open=indexedDB.open("byeolharu-v2",1);
        open.onerror=()=>resolve(false);
        open.onsuccess=()=>{
          const db=open.result,tx=db.transaction("scopes","readonly"),get=tx.objectStore("scopes").get(scope);
          get.onsuccess=()=>resolve(Object.values(get.result?.entities??{}).some(e=>e.kind==="habit_entries"&&e.id===habitId&&e.day!=="2025-01-01"&&e.data.memo==="첫 실천"));
          get.onerror=()=>resolve(false);tx.oncomplete=()=>db.close();
        };
      }),{scope,habitId},{timeout:8000});
      const saved=await readState(page);
      assert.equal(entries(saved)[0].data.memo,"과거 기록");
      assert.equal(entries(saved)[0].data.rating,3);
      assert.equal(entries(saved).at(-1).data.completed,true);
      assert.equal(entries(saved).at(-1).data.rating,0);
      assert.equal(entries(saved).at(-1).data.memo,"첫 실천");
      assert.ok(saved.outbox.length>=2,"day and record changes are durable");
      await page.reload({waitUntil:"domcontentloaded"});
      await page.getByRole("button",{name:"계정 및 데이터 관리"}).click();
      await page.getByText("offline@example.invalid",{exact:true}).waitFor({timeout:8000});
      const reopened=await readState(page);
      assert.deepEqual(reopened.outbox,saved.outbox);
      assert.equal(entries(reopened).at(-1).data.memo,"첫 실천");
      assert.deepEqual(errors,[]);
      assert.deepEqual(remote,[],"known offline expired session issues no cloud HTTP request");
      console.log("PASS: expired member cache opens and saves in packaged bundle offline, preserves history and Outbox after reload");
    } finally {await page.close();}
  }
  {
    const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
    let release, authRequests=0;
    const gate=new Promise(resolve=>{release=resolve;});
    try {
      await page.route("**/*",async route=>{
        const url=route.request().url();
        if(url.startsWith(origin+"/"))return route.continue();
        if(new URL(url).pathname==="/auth/v1/user"){
          const headers={"access-control-allow-origin":"*","access-control-allow-methods":"GET, OPTIONS",
            "access-control-allow-headers":route.request().headers()["access-control-request-headers"]??"*"};
          if(route.request().method()==="OPTIONS") return route.fulfill({status:204,headers});
          authRequests++;
          await gate;
          return route.fulfill({status:401,headers,contentType:"application/json",body:JSON.stringify({code:"bad_jwt",message:"synthetic denial"})});
        }
        return route.abort();
      });
      await seed(page,origin,false);
      await page.goto(origin+"/",{waitUntil:"domcontentloaded"});
      const heading=memberCard(page);
      await heading.waitFor({timeout:8000}); // proves the server response is not a startup dependency
      const before=await readState(page);
      release();
      await page.waitForFunction(marker=>localStorage.getItem(marker)===null,marker,{timeout:10000});
      await heading.waitFor({state:"hidden",timeout:10000});
      assert.ok(authRequests>0);
      // Auth lock has an actionable login entry on the full-screen loader.
      const loader=page.locator(".starlight-loading-full");
      const loaderLogin=loader.getByRole("button",{name:"로그인 확인",exact:true});
      await loaderLogin.waitFor({state:"visible",timeout:8000});
      assert.equal(await loaderLogin.count(),1);
      await loaderLogin.click({trial:true});
      await page.getByRole("button",{name:"계정 및 데이터 관리"}).click();
      await page.getByRole("dialog",{name:"내 계정",exact:true}).getByRole("button",{name:"데이터 관리",exact:true}).click();
      // The native modal leaves the loader mounted but inert underneath.
      // Assert the active data-management screen, not the background DOM.
      const records=page.getByRole("dialog",{name:"데이터 관리",exact:true});
      const local=records.getByRole("region",{name:"기기 기록",exact:true});
      const cloud=records.getByRole("region",{name:"클라우드 백업",exact:true});
      await local.getByText("로그인 확인 필요",{exact:true}).waitFor({timeout:8000});
      assert.equal(await local.getByText("이 기기에 기록 보관 중",{exact:true}).count(),0);
      assert.equal(await records.getByRole("button",{name:/기록 백업 (파일 내보내기|내려받기)/}).isEnabled(),false);
      assert.equal(await records.getByRole("button",{name:"이전 기록 원문 백업"}).count(),0);
      const recordsLogin=cloud.getByRole("button",{name:"로그인 확인",exact:true});
      assert.equal(await recordsLogin.count(),1);
      await recordsLogin.click({trial:true});
      const after=await readState(page);
      assert.deepEqual(after.entities,before.entities);
      assert.deepEqual(after.outbox,before.outbox);
      console.log("PASS: slow Auth does not delay local display; explicit server denial locks the prior scope without purging it");
    } finally {release();await page.close();}
  }
  {
    const page=await browser.newPage({viewport:{width:320,height:680},isMobile:true,hasTouch:true,colorScheme:"dark",reducedMotion:"reduce"});
    let release;
    const gate=new Promise(resolve=>{release=resolve;});
    const user={id:memberId,email:"offline@example.invalid",email_confirmed_at:"2025-01-01"};
    const definition={title,icon:"📚",timeGroup:"night",scheduledTime:null,alarmEnabled:false,position:0};
    try {
      await page.route("**/*",async route=>{
        const request=route.request(),url=new URL(request.url());
        if(request.url().startsWith(origin+"/"))return route.continue();
        const headers={"access-control-allow-origin":"*","access-control-allow-methods":"GET, POST, OPTIONS",
          "access-control-allow-headers":request.headers()["access-control-request-headers"]??"*","content-type":"application/json"};
        if(request.method()==="OPTIONS")return route.fulfill({status:204,headers});
        if(url.pathname==="/auth/v1/user")return route.fulfill({status:200,headers,body:JSON.stringify(user)});
        const name=url.pathname.replace("/rest/v1/rpc/","");
        let data;
        if(name==="initialize_profile")data="Asia/Seoul";
        else if(name==="pull_changes"){
          await gate;
          data={entities:[{key:"habits::"+habitId,kind:"habits",id:habitId,day:"",data:definition,version:1,deleted:false}],
            cursor:1,conflicts:[],snapshot:null,next_offset:null};
        } else if(name==="apply_operation"){
          const op=request.postDataJSON().p_operation;
          data={status:"applied",entities:op.changes.map(c=>({...c,version:2})),revision:2};
        } else return route.abort();
        return route.fulfill({status:200,headers,body:JSON.stringify(data)});
      });
      await seed(page,origin,false,false);
      await page.addInitScript(()=>{
        window.__starlightOnline=true;
        Object.defineProperty(navigator,"onLine",{get:()=>window.__starlightOnline});
      });
      await page.clock.install({time:new Date()});
      await page.goto(origin+"/",{waitUntil:"domcontentloaded"});
      const loader=page.locator(".starlight-loading-full");
      const progress=loader.getByRole("progressbar",{name:"클라우드 기록을 가져오고 있어요"});
      await progress.waitFor({timeout:10000});
      assert.equal(await page.locator(".byeolharu").getAttribute("data-launch-surface"), "preparing");
      assert.equal(await progress.getAttribute("aria-valuenow"),null);
      assert.equal(await loader.locator(".starlight-track-comet").evaluate(e=>getComputedStyle(e).animationName),"none");
      assert.equal(await page.getByRole("button",{name:"새 습관 추가",exact:true}).count(),0);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      // The account hub uses the approved compact card, even though its
      // generic section styles would otherwise reset the card's padding/border.
      await loader.getByRole("button",{name:"계정 및 데이터 관리",exact:true}).click();
      const hub=page.getByRole("dialog",{name:"내 계정",exact:true});
      const embedded=hub.getByRole("region",{name:"별하루 기록 준비",exact:true});
      await embedded.getByRole("progressbar",{name:"클라우드 기록을 가져오고 있어요",exact:true}).waitFor();
      assert.equal(await hub.locator(".account-status-line").count(),0);
      assert.equal(await embedded.getByText("회원 기록 가져오기 필요",{exact:true}).count(),0);
      assert.equal(await embedded.getByText("BYEOLHARU",{exact:true}).count(),0);
      assert.equal(await embedded.locator(".starlight-loading-message p").count(),1);
      assert.equal(await hub.getByRole("button",{name:"데이터 관리",exact:true}).isEnabled(),true);
      // Underlying full loader stays mounted during the native modal, so
      // SVG gradients/clip paths have to be unique across both instances.
      const markIds=await page.locator(".starlight-loading-mark defs [id]").evaluateAll(nodes=>nodes.map(n=>n.id));
      assert.equal(markIds.length,6);
      assert.equal(new Set(markIds).size,markIds.length);
      for(const colorScheme of ["dark","light"]){
        await page.emulateMedia({colorScheme,reducedMotion:"reduce"});
        await page.waitForFunction(theme=>document.querySelector(".byeolharu")?.classList.contains(theme)&&document.documentElement.dataset.byeolharuTheme===theme,colorScheme);
        for(const width of [320,390,430]){
          await page.setViewportSize({width,height:852});
          const geometry=await embedded.evaluate(e=>{
            const rect=e.getBoundingClientRect(),mark=e.querySelector(".starlight-loading-mark").getBoundingClientRect();
            const track=e.querySelector(".starlight-track").getBoundingClientRect(),style=getComputedStyle(e);
            return {height:rect.height,padding:style.paddingTop,border:style.borderTopWidth,radius:style.borderTopLeftRadius,
              inside:mark.top-rect.top>=15&&rect.bottom-track.bottom>=15&&track.left-rect.left>=16&&rect.right-track.right>=16,
              overflow:e.scrollWidth>e.clientWidth||document.documentElement.scrollWidth>innerWidth,
              markHeight:mark.height,trackHeight:track.height,highlight:getComputedStyle(e.querySelector(".starlight-mark-highlight")).stopColor};
          });
          assert.equal(geometry.padding,"16px");
          assert.equal(geometry.border,"1px");
          assert.equal(geometry.radius,"14px");
          assert.equal(geometry.inside,true);
          assert.equal(geometry.overflow,false);
          assert.equal(geometry.markHeight,34);
          assert.equal(geometry.trackHeight,4);
          assert.equal(geometry.highlight,colorScheme==="dark"?"rgb(255, 244, 193)":"rgb(255, 243, 184)");
          assert.ok(geometry.height<190,`Compact loading card at ${width}px/${colorScheme}: ${geometry.height}px`);
        }
      }
      await page.setViewportSize({width:320,height:680});
      await page.emulateMedia({colorScheme:"dark",reducedMotion:"reduce"});
      await hub.getByRole("button",{name:"닫기",exact:true}).click();
      await page.clock.fastForward(8100);
      await loader.getByText(/조금 오래 걸리고 있어요/).waitFor({timeout:5000});
      await loader.getByRole("button",{name:"데이터 관리",exact:true}).waitFor();
      assert.equal(await loader.getByRole("button",{name:"다시 시도",exact:true}).count(),0);
      await page.evaluate(()=>{
        window.__starlightOnline=false;
        window.dispatchEvent(new Event("offline"));
      });
      await loader.getByText("인터넷 연결을 기다리고 있어요",{exact:true}).waitFor({timeout:5000});
      assert.equal(await page.locator(".byeolharu").getAttribute("data-launch-surface"), "presentable");
      assert.equal(await loader.getByRole("progressbar").count(),0);
      await page.evaluate(()=>{
        window.__starlightOnline=true;
        window.dispatchEvent(new Event("online"));
      });
      release();
      await memberCard(page).waitFor({timeout:10000});
      assert.equal(await loader.count(),0);
      assert.equal(await page.locator(".byeolharu").getAttribute("data-launch-surface"), "presentable");
      assert.equal((await readState(page)).hydrated,true);
      console.log("PASS: first member restore shows actual indeterminate progress, accessible reduced motion, slow/offline recovery, then local habits");
    } finally {release();await page.close();}
  }
}

/** Actual packaged app + SDK against a synthetic authenticated RPC endpoint.
 * The fixture measures record RPCs, not Supabase's independent Auth refresh. */
export async function assertForegroundSync(browser, origin) {
  const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true,timezoneId:"Asia/Seoul"});
  const rpc=[], auth=[], applied=new Map(), changes=[];
  let revision=1, failPrepare=false, logoutRequests=0, successfulLogout=false;
  let lateOperationId;
  let holdPrepare;
  const holdNextPrepare=()=>{
    let release;
    holdPrepare=new Promise(resolve=>{release=resolve;});
    return release;
  };
  const releasePrepare=holdNextPrepare();
  const user={id:memberId,email:"offline@example.invalid",email_confirmed_at:"2025-01-01"};
  const waitState=async predicate=>{
    for(let i=0;i<100;i++){
      const state=await readState(page);
      if(predicate(state))return state;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    throw Error("Timed out waiting for synthetic member sync");
  };
  const count=(name)=>rpc.filter(r=>r.name===name).length;
  try {
    await page.route("**/*", async route=>{
      const request=route.request(),url=new URL(request.url());
      if(request.url().startsWith(origin+"/"))return route.continue();
      const headers={"access-control-allow-origin":"*","access-control-allow-methods":"GET, POST, OPTIONS",
        "access-control-allow-headers":request.headers()["access-control-request-headers"]??"*",
        "content-type":"application/json"};
      if(request.method()==="OPTIONS")return route.fulfill({status:204,headers});
      if(url.pathname==="/auth/v1/user"){
        auth.push(request.headers().authorization);
        return route.fulfill({status:200,headers,body:JSON.stringify(user)});
      }
      if(url.pathname==="/auth/v1/logout"){
        logoutRequests++;
        if (successfulLogout) {
          // Model a transaction already queued in a second tab before local
          // sign-out. The remote response is held until that write commits.
          lateOperationId = await page.evaluate(scope => new Promise((resolve,reject) => {
            const open=indexedDB.open("byeolharu-v2",1);
            open.onerror=()=>reject(open.error);
            open.onsuccess=()=>{
              const db=open.result,tx=db.transaction("scopes","readwrite"),store=tx.objectStore("scopes");
              const request=store.get(scope);
              const id=crypto.randomUUID();
              request.onsuccess=()=>{
                const s=request.result;
                const base=Object.values(s.entities).find(row=>row.kind==="habit_entries");
                const data={...base.data,memo:"로그아웃 직전 다른 탭 기록"};
                s.entities[base.key]={...base,data};
                s.outbox.push({id,createdAt:new Date().toISOString(),changes:[{...base,data,base}]});
                s.localRevision=(s.localRevision??0)+1;
                store.put(s,scope);
              };
              tx.oncomplete=()=>{db.close();resolve(id);};
              tx.onerror=()=>{db.close();reject(tx.error);};
            };
          }),scope);
          return route.fulfill({status:204,headers});
        }
        // The pinned SDK has already removed the local session when remote
        // refresh-token revocation fails. It must not resurrect that member.
        return route.fulfill({status:503,headers,body:JSON.stringify({message:"synthetic logout failure"})});
      }
      const name=url.pathname.replace("/rest/v1/rpc/","");
      if(!["initialize_profile","pull_changes","apply_operation"].includes(name))
        return route.abort();
      assert.equal(request.headers().authorization,"Bearer synthetic-not-a-server-credential");
      const args=request.postDataJSON();rpc.push({name,args});
      let data;
      if(name==="initialize_profile"){
        if(holdPrepare){const gate=holdPrepare;holdPrepare=undefined;await gate;}
        if(failPrepare){
          failPrepare=false;
          return route.fulfill({status:503,headers,body:JSON.stringify({message:"synthetic preflight failure"})});
        }
        data="Asia/Seoul";
      }
      if(name==="pull_changes")data={
        entities:changes.filter(c=>c.revision>args.p_cursor).flatMap(c=>c.entities),
        cursor:revision,conflicts:[],snapshot:null,next_offset:null
      };
      if(name==="apply_operation"){
        const op=args.p_operation;
        if(!applied.has(op.id)){
          const entities=op.changes.map(c=>({key:c.key,id:c.id,day:c.day,kind:c.kind,
            data:c.data,deleted:c.deleted,version:++revision}));
          const result={status:"applied",entities,revision};
          applied.set(op.id,result);changes.push(result);
        }
        data=applied.get(op.id);
      }
      return route.fulfill({status:200,headers,body:JSON.stringify(data)});
    });
    await seed(page,origin,false);
    await page.addInitScript(()=>{
      window.__syncOnline=false;
      Object.defineProperty(navigator,"onLine",{get:()=>window.__syncOnline});
    });
    await page.clock.install({time:new Date()});
    await page.goto(origin+"/",{waitUntil:"domcontentloaded"});
    await memberCard(page).waitFor({timeout:8000});
    assert.equal(await page.locator(".starlight-sync-home").count(),0,"offline home has no running progress");
    await recordPractice(page,"첫 실천");
    const local=await waitState(s=>entries(s).at(-1)?.data.memo==="첫 실천");
    assert.ok(local.outbox.length>=2);
    const ids=local.outbox.map(x=>x.id);
    assert.equal(rpc.length,0);
    // Explicit sync while offline reports local preservation without invoking RPC.
    await page.getByRole("button",{name:"계정 및 데이터 관리"}).click();
    await page.getByRole("button",{name:"데이터 관리",exact:true}).click();
    await page.getByRole("button",{name:"지금 동기화",exact:true}).click();
    const waiting=page.getByRole("region",{name:"클라우드 백업",exact:true});
    await page.getByRole("region",{name:"기기 기록",exact:true}).getByText("이 기기에 기록 보관 중",{exact:true}).waitFor({timeout:5000});
    await waiting.getByText("인터넷 연결 대기",{exact:true}).waitFor({timeout:5000});
    await waiting.getByText("전송 대기 변경사항 "+local.outbox.length+"건",{exact:true}).waitFor({timeout:5000});
    await waiting.getByText("인터넷에 연결되면 동기화할 수 있어요. 기기 기록은 보존됩니다.",{exact:true}).waitFor({timeout:5000});
    assert.equal(await waiting.getByRole("status").count(),1);
    assert.equal(await waiting.getByRole("alert").count(),0);
    assert.equal(rpc.length,0);
    await page.evaluate(()=>{
      window.__syncOnline=true;
      window.dispatchEvent(new Event("online"));
      window.dispatchEvent(new Event("online"));
      window.dispatchEvent(new Event("byeolharu:native-resume"));
    });
    await waiting.getByText("클라우드 동기화 중",{exact:true}).waitFor({timeout:8000});
    assert.equal(await waiting.getByText("인터넷 연결 대기",{exact:true}).count(),0);
    assert.equal(await page.getByRole("button",{name:"지금 동기화",exact:true}).isDisabled(),true);
    assert.deepEqual((await readState(page)).outbox.map(x=>x.id),ids);
    const manualProgress=waiting.getByRole("progressbar",{name:"계정 정보를 확인하고 있어요"});
    await manualProgress.waitFor({timeout:5000});
    assert.equal(await manualProgress.getAttribute("aria-valuenow"),null);
    await waiting.locator(".starlight-sync-in-records").getByText("계정 정보를 확인하고 있어요",{exact:true}).waitFor();
    await page.keyboard.press("Escape");await page.keyboard.press("Escape");
    const homeProgress=page.locator(".starlight-sync-home");
    const homeIndicator=homeProgress.getByRole("progressbar",{name:"계정 정보를 확인하고 있어요"});
    await homeIndicator.waitFor({timeout:5000});
    assert.equal(await homeIndicator.getAttribute("aria-valuenow"),null);
    const homeStatus=homeProgress.getByRole("status");
    assert.equal(await homeStatus.locator("strong").innerText(),"기록 동기화 중");
    assert.equal(await homeStatus.locator(".sr-only").textContent(),"계정 정보를 확인하고 있어요");
    assert.doesNotMatch(await homeStatus.textContent(),/기록 가능|동기화하는 동안에도/);
    assert.equal(await homeStatus.locator("p, small").count(),0);
    // Home is a single compact status row, not another account-style card.
    // Foreground sync uses a single star. Startup loading keeps its comet track.
    assert.equal(await homeProgress.locator(".starlight-waiting-star svg").count(),1);
    assert.equal(await homeProgress.locator(".starlight-track").count(),0);
    for(const colorScheme of ["dark","light"]){
      await page.emulateMedia({colorScheme,reducedMotion:"reduce"});
      await page.waitForFunction(theme=>document.querySelector(".byeolharu")?.classList.contains(theme)&&document.documentElement.dataset.byeolharuTheme===theme,colorScheme);
      for(const width of [320,390,430]){
        await page.setViewportSize({width,height:852});
        const geometry=await homeProgress.evaluate(e=>{
          const rect=e.getBoundingClientRect(), style=getComputedStyle(e);
          const star=e.querySelector(".starlight-waiting-star svg");
          const icon=star.getBoundingClientRect();
          const phase=e.querySelector(".sr-only");
          const hiddenStyle=getComputedStyle(phase);
          return {height:rect.height,border:style.borderTopWidth,background:style.backgroundColor,
            padding:style.paddingTop,starWidth:icon.width,starHeight:icon.height,
            phaseHidden:hiddenStyle.position==="absolute"&&hiddenStyle.overflow==="hidden"&&phase.getBoundingClientRect().width<=1,
            animation:getComputedStyle(star).animationName,
            overflow:e.scrollWidth>e.clientWidth||document.documentElement.scrollWidth>innerWidth};
        });
        assert.equal(geometry.border,"0px");
        assert.equal(geometry.background,"rgba(0, 0, 0, 0)");
        assert.equal(geometry.padding,"0px");
        assert.equal(geometry.starWidth,15);
        assert.equal(geometry.starHeight,16);
        assert.equal(geometry.phaseHidden,true);
        assert.equal(geometry.animation,"none");
        assert.equal(geometry.overflow,false);
        assert.ok(geometry.height<=55,`Compact home sync at ${width}px/${colorScheme}: ${geometry.height}px`);
      }
    }
    await page.setViewportSize({width:393,height:852});
    await page.emulateMedia({colorScheme:"light",reducedMotion:"no-preference"});
    const starMotion=await homeIndicator.locator("svg").evaluate(e=>{
      const style=getComputedStyle(e);
      return {name:style.animationName,direction:style.animationDirection,duration:style.animationDuration,timing:style.animationTimingFunction};
    });
    assert.deepEqual(starMotion,{name:"star-wait",direction:"alternate",duration:"1.5s",timing:"ease-in-out"});
    await page.getByRole("button",{name:"새 습관 추가",exact:true}).click({trial:true});
    assert.equal(await page.locator(".starlight-loading-full").count(),0);
    await page.getByRole("button",{name:"계정 및 데이터 관리"}).click();
    await page.getByRole("button",{name:"데이터 관리",exact:true}).click();
    releasePrepare();
    const synced=await waitState(s=>s.outbox.length===0&&s.sync?.phase==="succeeded");
    assert.equal(count("initialize_profile"),1);
    assert.deepEqual([...applied.keys()],ids);
    assert.equal(entries(synced).at(-1).data.memo,"첫 실천");
    assert.equal(entries(synced)[0].data.memo,"과거 기록");
    assert.equal(entries(synced)[0].data.rating,3);
    assert.equal(entries(synced).at(-1).data.rating,0);
    const cloud=page.getByRole("region",{name:"클라우드 백업",exact:true});
    await cloud.getByText("클라우드 동기화 완료",{exact:true}).waitFor({timeout:8000});
    assert.equal(await cloud.getByText(/전송 대기 변경사항/).count(),0);
    assert.match(await cloud.innerText(),/마지막 동기화 성공 · 20/);
    await page.keyboard.press("Escape");await page.keyboard.press("Escape");
    await homeProgress.waitFor({state:"detached",timeout:5000});
    // Simulated elapsed minute: the old 30s idle poll would have run twice.
    await page.clock.fastForward(60000);
    assert.equal(count("initialize_profile"),1);
    await recordPractice(page,"첫 수정");await waitState(s=>entries(s).at(-1)?.data.memo==="첫 수정");
    await recordPractice(page,"두 번째 수정");await waitState(s=>entries(s).at(-1)?.data.memo==="두 번째 수정");
    assert.equal(count("initialize_profile"),1,"rapid committed edits are batched");
    // Native activity can pause without a visibilitychange event. No new RPC
    // while the pending batch is due; the native active signal re-arms it.
    await page.evaluate(()=>window.dispatchEvent(new Event("byeolharu:native-pause")));
    await page.clock.fastForward(16000);
    assert.equal(count("initialize_profile"),1,"no background data RPC");
    // WebView visibility may arrive before the native bridge's active event.
    await page.evaluate(()=>{
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("byeolharu:native-resume"));
    });
    await page.clock.fastForward(1000);
    assert.equal(count("initialize_profile"),1,"visibility/resume cannot reopen the native gate");
    await page.evaluate(()=>window.dispatchEvent(new Event("byeolharu:native-active")));
    const drained=await waitState(s=>s.outbox.length===0&&s.sync?.phase==="succeeded");
    assert.equal(count("initialize_profile"),2,"one batched run after resume");
    assert.equal(entries(drained).at(-1).data.memo,"두 번째 수정");
    const pulls=count("pull_changes");
    // Explicit request bypasses the idle deadline and performs one delta pull.
    await page.getByRole("button",{name:"계정 및 데이터 관리"}).click();
    await page.getByRole("button",{name:"데이터 관리",exact:true}).click();
    await page.getByRole("button",{name:"지금 동기화",exact:true}).click();
    for(let i=0;i<100&&count("pull_changes")===pulls;i++)await new Promise(resolve=>setTimeout(resolve,100));
    await waitState(s=>s.sync?.phase==="succeeded"&&s.outbox.length===0);
    assert.equal(count("initialize_profile"),3);
    assert.equal(count("pull_changes"),pulls+1);
    assert.ok(auth.length>0);
    // A failed explicit retry stays actionable, then a real next attempt
    // supersedes the old error while its RPC is in flight.
    failPrepare=true;
    await page.getByRole("button",{name:"지금 동기화",exact:true}).click();
    await waitState(s=>s.sync?.phase==="failed");
    await cloud.getByText("동기화 실패",{exact:true}).waitFor({timeout:8000});
    const releaseRetry=holdNextPrepare();
    await page.getByRole("button",{name:"지금 동기화",exact:true}).click();
    await cloud.getByText("클라우드 동기화 중",{exact:true}).waitFor({timeout:8000});
    assert.equal(await cloud.getByText("동기화 실패",{exact:true}).count(),0);
    releaseRetry();
    await cloud.getByText("클라우드 동기화 완료",{exact:true}).waitFor({timeout:8000});
    console.log("PASS: packaged foreground sync — offline manual/no RPC, reconnect and failed retry progress, durable IDs, idle silence, native gate, explicit single pull");

    // Exercise the hook's actual failure recovery without changing the
    // production SDK or reviving a signed-out session: simulate a delayed
    // storage read error before the SDK removes the session.
    await page.keyboard.press("Escape");await page.keyboard.press("Escape");
    await recordPractice(page,"재연결 전 수정");
    const pending=await waitState(s=>entries(s).at(-1)?.data.memo==="재연결 전 수정"&&s.outbox.length>0);
    const pendingIds=pending.outbox.map(x=>x.id);
    failPrepare=true;
    await page.evaluate(({authKey,marker})=>{
      const getItem=Storage.prototype.getItem, removeItem=Storage.prototype.removeItem;
      let failRead=false;
      Storage.prototype.removeItem=function(key){
        const result=removeItem.call(this,key);
        if(key===marker)failRead=true;
        return result;
      };
      Storage.prototype.getItem=function(key){
        // Only the next SDK session read, not synchronous local scope checks.
        if(failRead&&key===authKey&&new Error().stack?.includes("__loadSession")){
          failRead=false;
          return new Promise((_,reject)=>{
            window.__rejectSignoutRead=()=>{
              Storage.prototype.getItem=getItem;
              Storage.prototype.removeItem=removeItem;
              reject(new Error("synthetic sign-out storage read failure"));
            };
          });
        }
        return getItem.call(this,key);
      };
    },{authKey,marker});
    page.once("dialog",dialog=>dialog.accept());
    await page.getByRole("button",{name:"계정 및 데이터 관리"}).click();
    await page.getByRole("button",{name:"계정 관리",exact:true}).click();
    await page.getByRole("button",{name:"로그아웃",exact:true}).click();
    await page.waitForFunction(()=>typeof window.__rejectSignoutRead==="function",null,{timeout:10000});
    assert.equal(await page.evaluate(marker=>localStorage.getItem(marker),marker),null);
    const beforeRecovery=count("initialize_profile");
    // Preflight transient backoff (including jitter) expires while the
    // identity marker is absent. The same durable operation must stay queued.
    await page.clock.fastForward(40_000);
    assert.equal(count("initialize_profile"),beforeRecovery);
    assert.deepEqual((await readState(page)).outbox.map(x=>x.id),pendingIds);
    await page.evaluate(()=>window.__rejectSignoutRead());
    const recovered=await waitState(s=>s.outbox.length===0&&s.sync?.phase==="succeeded");
    assert.equal(await page.evaluate(marker=>localStorage.getItem(marker),marker),memberId);
    assert.equal(count("initialize_profile"),beforeRecovery+1);
    assert.deepEqual([...applied.keys()].slice(-pendingIds.length),pendingIds);
    assert.equal(entries(recovered).at(-1).data.memo,"재연결 전 수정");
    assert.equal(entries(recovered)[0].data.memo,"과거 기록");
    console.log("PASS: failed sign-out before session removal re-arms expired backoff and sends the original durable IDs without another edit");

    // Contrast with the normal local sign-out path: remote revocation fails
    // after SIGNED_OUT. The old scope must not be reopened or scheduled.
    await page.getByRole("button",{name:"로그아웃",exact:true}).click();
    await page.waitForFunction(({authKey,marker})=>localStorage.getItem(authKey)===null&&localStorage.getItem(marker)===null,{authKey,marker},{timeout:10000});
    for(let i=0;i<100&&logoutRequests===0;i++)await new Promise(resolve=>setTimeout(resolve,100));
    assert.equal(logoutRequests,1);
    const afterLogout=count("initialize_profile");
    await page.clock.fastForward(16*60_000);
    assert.equal(count("initialize_profile"),afterLogout,"signed-out member never resumes sync");
    assert.equal(await page.evaluate(marker=>localStorage.getItem(marker),marker),null);
    assert.deepEqual((await readState(page)).entities,recovered.entities);
    console.log("PASS: remote revocation error after local SIGNED_OUT retains the old data without reopening its scope");

    // A successful sign-out must also retain new local work that arrives
    // between the user's approved snapshot and actual cleanup.
    successfulLogout=true;
    revision=1; changes.length=0; applied.clear();
    await seed(page,origin,false);
    await page.goto(origin+"/",{waitUntil:"domcontentloaded"});
    await memberCard(page).waitFor({timeout:8000});
    await page.evaluate(()=>{
      window.__syncOnline=true;
      window.dispatchEvent(new Event("online"));
    });
    await waitState(s=>s.outbox.length===0&&s.sync?.phase==="succeeded");
    await page.getByRole("button",{name:"계정 및 데이터 관리"}).click();
    await page.getByRole("button",{name:"계정 관리",exact:true}).click();
    await page.getByRole("button",{name:"로그아웃",exact:true}).click();
    await page.getByText("같은 계정으로 다시 로그인해 확인해주세요.",{exact:false}).waitFor({timeout:10000});
    assert.equal(logoutRequests,2);
    assert.ok(lateOperationId);
    const retained=await readState(page);
    assert.ok(retained.outbox.some(op=>op.id===lateOperationId));
    assert.ok(entries(retained).some(row=>row.data.memo==="로그아웃 직전 다른 탭 기록"));
    assert.equal(await page.evaluate(marker=>localStorage.getItem(marker),marker),null);
    assert.equal(await memberCard(page).count(),0);
    console.log("PASS: successful logout retains a late committed member operation and hides that member scope");

  } finally {await page.close();}
}
