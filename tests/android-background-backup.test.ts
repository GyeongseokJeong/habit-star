import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { MemberRepository } from "../lib/habits/repository";
import type { Habit, Operation } from "../lib/habits/domain";
import { ANDROID_AUTH_KEY, VERIFIED_USER_KEY } from "../lib/supabase/android-local-identity";
import { allowedBackupRequest, runBackgroundBackup } from "../mobile/packaged-guest/background-backup";

const memberId = "2a2847e3-6f51-4bdc-8b8c-99fa10bf2581";
const user = {id:memberId,email_confirmed_at:"2025-01-01"};
const habit:Habit = {id:"2a2847e3-6f51-4bdc-8b8c-99fa10bf2582",title:"독서",icon:"📚",timeGroup:"morning",alarmEnabled:false,completed:false,rating:0,memo:""};
const url = "https://example.supabase.co";
const session = () => JSON.stringify({user,expires_at:Math.floor(Date.now()/1000)+3600,access_token:"synthetic-bearer",refresh_token:"synthetic-refresh"});
const json = (body:unknown,status=200) => new Response(JSON.stringify(body), {status,headers:{"Content-Type":"application/json"}});
function lock(available=true) {
  vi.stubGlobal("navigator",{onLine:true,locks:{request:async (_name:string,_opts:unknown,cb:(lock:unknown)=>unknown)=>cb(available?{}:null)}});
}
async function fixture(count=1) {
  const repo = new MemberRepository(memberId);
  await repo.initialize();
  await repo.mutate(s=>{s.hydrated=true;s.cursor=1;});
  await repo.create(habit);
  for(let i=0;i<count-1;i++)await repo.update(habit.id,{memo:"record "+i});
  const values = new Map([[ANDROID_AUTH_KEY,session()],[VERIFIED_USER_KEY,memberId]]);
  const storage = {getItem:(key:string)=>values.get(key)??null,removeItem:(key:string)=>{values.delete(key);}};
  const original = (await repo.state()).outbox;
  let allowed=true;
  let behavior:"ok"|"lost"|"switch"|"denied"="ok";
  const calls:string[]=[],operations:Operation[]=[];
  const clearRejectedDisplay=vi.fn(()=>true);
  const http:typeof fetch=vi.fn(async(resource,init)=>{
    const path=new URL(String(resource)).pathname;
    calls.push(path);
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer synthetic-bearer");
    expect(init?.redirect).toBe("error");
    if(path==="/auth/v1/user")return behavior==="denied"?json({message:"invalid token",code:"bad_jwt"},401):json(user);
    if(path.endsWith("/initialize_profile"))return json("Asia/Seoul");
    if(path.endsWith("/pull_changes"))return json({entities:[],cursor:1,conflicts:[],snapshot:null,next_offset:null});
    if(path.endsWith("/apply_operation")){
      const op=JSON.parse(String(init?.body)).p_operation as Operation;
      operations.push(op);
      if(behavior==="lost")throw new TypeError("network failure");
      if(behavior==="switch"){allowed=false;values.delete(VERIFIED_USER_KEY);}
      return json({status:"applied",entities:op.changes.map(c=>({...c,version:1})),revision:2});
    }
    throw Error("unexpected HTTP");
  });
  const run=()=>runBackgroundBackup({origin:"https://localhost",deadline:Date.now()+39000,storage,nativeAllowed:()=>allowed,
    clearRejectedDisplay,supabaseUrl:url,publishableKey:"sb_publishable_synthetic",fetch:http});
  return {repo,values,original,calls,operations,run,clearRejectedDisplay,setBehavior:(v:typeof behavior)=>{behavior=v;}};
}
describe("Android pending-only detached backup",()=>{
  beforeEach(()=>{vi.stubGlobal("indexedDB",new IDBFactory());lock();});
  afterEach(()=>vi.unstubAllGlobals());
  it("uses exact existing bearer and queued IDs; limits sends to ten and does not rotate the session",async()=>{
    const f=await fixture(12);
    try {
      expect(f.original.length).toBeGreaterThan(10);
      const oldSession=f.values.get(ANDROID_AUTH_KEY);
      expect(await f.run()).toBe("retry");
      expect(f.operations.map(op=>op.id)).toEqual(f.original.slice(0,10).map(op=>op.id));
      expect((await f.repo.state()).outbox.map(op=>op.id)).toEqual(f.original.slice(10).map(op=>op.id));
      expect(await f.run()).toBe("done");
      expect((await f.repo.state()).outbox).toEqual([]);
      expect(f.values.get(ANDROID_AUTH_KEY)).toBe(oldSession);
      expect(f.calls.every(path=>!path.includes("token"))).toBe(true);
      const count=f.calls.length;
      expect(await f.run()).toBe("deferred");
      expect(f.calls).toHaveLength(count);
    }finally{f.repo.close();}
  });
  for(const scenario of ["guest","unverified","expired","unhydrated","terminal","import","import-lock","conflict","offline","busy"] as const)
    it("makes no HTTP for "+scenario,async()=>{
      const f=await fixture();
      try {
        if(scenario==="guest")f.values.clear();
        if(scenario==="unverified")f.values.delete(VERIFIED_USER_KEY);
        if(scenario==="expired")f.values.set(ANDROID_AUTH_KEY,JSON.stringify({...JSON.parse(session()),expires_at:1}));
        if(scenario==="unhydrated")await f.repo.mutate(s=>{s.hydrated=false;});
        if(scenario==="terminal")await f.repo.mutate(s=>{s.sync={phase:"failed",error:"operation_id_reused"};});
        if(scenario==="import")await f.repo.mutate(s=>{s.importJournal={id:"batch",hash:"hash",items:[]};});
        if(scenario==="import-lock")await f.repo.mutate(s=>{s.importLock={owner:"other",until:Date.now()+10000};});
        if(scenario==="conflict")await f.repo.mutate(s=>{s.conflicts=[{id:"conflict",operation:s.outbox[0],remote:[],resolved:false}];});
        if(scenario==="offline")vi.stubGlobal("navigator",{onLine:false});
        if(scenario==="busy")lock(false);
        expect(await f.run()).toBe(scenario==="busy"?"retry":"deferred");
        expect(f.calls).toEqual([]);
        expect((await f.repo.state()).outbox).toEqual(f.original);
      }finally{f.repo.close();}
    });
  it("re-checks eligibility inside the shared lock before any HTTP",async()=>{
    const f=await fixture();
    try{
      vi.stubGlobal("navigator",{onLine:true,locks:{request:async (_name:string,_opts:unknown,cb:(lock:unknown)=>unknown)=>{
        await f.repo.mutate(s=>{s.importJournal={id:"batch",hash:"hash",items:[]};});
        return cb({});
      }}});
      expect(await f.run()).toBe("retry");
      expect(f.calls).toEqual([]);
      expect((await f.repo.state()).outbox).toEqual(f.original);
    }finally{f.repo.close();}
  });
  for(const behavior of ["lost","switch"] as const)it("retains the unacknowledged operation after "+behavior,async()=>{
    const f=await fixture();
    try {
      f.setBehavior(behavior);
      expect(await f.run()).toBe("retry");
      expect(f.operations.map(o=>o.id)).toEqual(f.original.map(o=>o.id));
      expect((await f.repo.state()).outbox).toEqual(f.original);
    }finally{f.repo.close();}
  });
  it("clears projection and marker only on explicit Auth rejection, preserving records",async()=>{
    const f=await fixture();
    try{
      f.setBehavior("denied");
      expect(await f.run()).toBe("auth-denied");
      expect(f.clearRejectedDisplay).toHaveBeenCalledOnce();
      expect(f.values.has(VERIFIED_USER_KEY)).toBe(false);
      expect(f.values.has(ANDROID_AUTH_KEY)).toBe(true);
      expect(f.calls).toEqual(["/auth/v1/user"]);
      expect((await f.repo.state()).outbox).toEqual(f.original);
    }finally{f.repo.close();}
  });
  it("allows only the exact HTTPS project, verification and three RPCs",()=>{
    expect(allowedBackupRequest(url,url+"/auth/v1/user","GET")).toBe(true);
    expect(allowedBackupRequest(url,url+"/rest/v1/rpc/apply_operation","POST")).toBe(true);
    for(const [target,method] of [[url+"/auth/v1/token","POST"],[url+"/auth/v1/user","POST"],[url+"/rest/v1/rpc/apply_operation","GET"],
      ["https://other.supabase.co/auth/v1/user","GET"],["http://example.supabase.co/auth/v1/user","GET"],["https://u@example.supabase.co/auth/v1/user","GET"]])
      expect(allowedBackupRequest(url,target,method)).toBe(false);
  });
});
