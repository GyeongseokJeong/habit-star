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

async function seed(page, origin, expired) {
  await page.goto(origin + "/__wrapup_fixture__");
  await page.evaluate(async ({memberId,habitId,title,scope,authKey,marker,expired}) => {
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
        tx.objectStore("scopes").put({entities:Object.fromEntries(rows.map(row=>[row.key,row])),
          outbox:[],conflicts:[],cursor:1,hydrated:true,timezone:"Asia/Seoul"},scope);
        tx.oncomplete=()=>{db.close();resolve();};
        tx.onerror=()=>{db.close();reject(tx.error);};
      };
    });
  },{memberId,habitId,title,scope,authKey,marker,expired});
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
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    try {
      // Never reach the actual configured cloud; this is a synthetic cache.
      await page.route("**/*",route=>route.request().url().startsWith(origin+"/")?route.continue():route.abort());
      await seed(page,origin,true);
      await page.addInitScript(()=>Object.defineProperty(navigator,"onLine",{get:()=>false}));
      await page.goto(origin+"/",{waitUntil:"domcontentloaded"});
      const star=page.getByRole("button",{name:title+" 4점",exact:true});
      await star.waitFor({timeout:8000});
      await star.click();
      await page.waitForFunction(({scope,habitId})=>new Promise(resolve=>{
        const open=indexedDB.open("byeolharu-v2",1);
        open.onerror=()=>resolve(false);
        open.onsuccess=()=>{
          const db=open.result,tx=db.transaction("scopes","readonly"),get=tx.objectStore("scopes").get(scope);
          get.onsuccess=()=>resolve(Object.values(get.result?.entities??{}).some(e=>e.kind==="habit_entries"&&e.id===habitId&&e.day!=="2025-01-01"&&e.data.rating===4));
          get.onerror=()=>resolve(false);tx.oncomplete=()=>db.close();
        };
      }),{scope,habitId},{timeout:8000});
      const saved=await readState(page);
      assert.equal(entries(saved)[0].data.memo,"과거 기록");
      assert.equal(entries(saved).at(-1).data.rating,4);
      assert.ok(saved.outbox.length>=2,"day and record changes are durable");
      await page.reload({waitUntil:"domcontentloaded"});
      await page.getByRole("button",{name:"계정 및 데이터 관리"}).click();
      await page.getByText("offline@example.invalid",{exact:true}).waitFor({timeout:8000});
      const reopened=await readState(page);
      assert.deepEqual(reopened.outbox,saved.outbox);
      assert.equal(entries(reopened).at(-1).data.rating,4);
      assert.deepEqual(errors,[]);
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
      const star=page.getByRole("button",{name:title+" 4점",exact:true});
      await star.waitFor({timeout:8000}); // proves the server response is not a startup dependency
      const before=await readState(page);
      release();
      await page.waitForFunction(marker=>localStorage.getItem(marker)===null,marker,{timeout:10000});
      await star.waitFor({state:"hidden",timeout:10000});
      assert.ok(authRequests>0);
      const after=await readState(page);
      assert.deepEqual(after.entities,before.entities);
      assert.deepEqual(after.outbox,before.outbox);
      console.log("PASS: slow Auth does not delay local display; explicit server denial locks the prior scope without purging it");
    } finally {release();await page.close();}
  }
}
