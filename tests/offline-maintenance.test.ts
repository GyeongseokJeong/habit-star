import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { LocalRepository, MemberRepository } from "../lib/habits/repository";
import { dateKey, entityKey, type Habit } from "../lib/habits/domain";
import { runOfflineMaintenance } from "../mobile/packaged-guest/offline-maintenance";
import { runColdWidgetPractice } from "../mobile/packaged-guest/widget-cold-practice";
import { HABIT_REMINDER_OPT_IN_KEY, WRAPUP_REMINDER_STORAGE_PREFIX } from "../mobile/packaged-guest/reminder-preferences";
import { ANDROID_AUTH_KEY, VERIFIED_USER_KEY } from "../lib/supabase/android-local-identity";

const origin="https://localhost";
const memberId="2a2847e3-6f51-4bdc-8b8c-99fa10bf2581";
const habitId="2a2847e3-6f51-4bdc-8b8c-99fa10bf2582";
const scope="member:"+memberId;
const habit:Habit={id:habitId,title:"독서",icon:"📚",timeGroup:"morning",alarmEnabled:true,scheduledTime:"08:00",
  completed:true,rating:4,memo:"어제의 기록"};
const zone="America/Los_Angeles";
function identity(member:boolean) {
  const values:Record<string,string> = member ? {
    [ANDROID_AUTH_KEY]:JSON.stringify({user:{id:memberId,email_confirmed_at:"2025-01-01"},expires_at:1,access_token:"synthetic",refresh_token:"synthetic"}),
    [VERIFIED_USER_KEY]:memberId,
  }:{};
  return {values,storage:{getItem:(key:string)=>values[key]??null}};
}
function inputs(storage:Pick<Storage,"getItem">) {
  return {origin,deadline:Date.now()+6500,storage,nativeAllowed:()=>true,widgetAllowed:()=>true,
    widgets:true,directPractice:true,reminders:true,exact:false};
}
async function fixture(member:boolean) {
  const {values,storage}=identity(member);
  const repo=member?new MemberRepository(memberId):new LocalRepository("guest",()=>[],storage);
  await repo.initialize();
  if(member){await repo.mutate(s=>{s.hydrated=true;s.timezone=zone;});await repo.ensureDay();}
  await repo.create(habit);
  await repo.update(habitId,{completed:true,rating:4,memo:"어제의 기록"});
  return {repo,values,storage};
}
function localCutoff(member:boolean) {
  return member?new Date("2026-11-30T13:00:00Z"):new Date(2026,10,30,5,0,0);
}
describe("Android detached offline maintenance",()=>{
  beforeEach(()=>{vi.stubGlobal("indexedDB",new IDBFactory());vi.useFakeTimers({toFake:["Date"]});});
  afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
  for(const member of [false,true])it("creates today's seed once, preserves history and restores real widget actions: member="+member,async()=>{
    const cutoff=localCutoff(member);
    vi.setSystemTime(new Date(cutoff.getTime()-6*3600000));
    const {repo,storage,values}=await fixture(member);
    try{
      const past=await repo.load(),before=await repo.state();
      const old=await runOfflineMaintenance(inputs(storage));
      if(old.status!=="ready"||!old.summary)throw Error("old projection missing");
      const previousKey=old.summary.rows[0].actionKey!;
      // A click at 00:30 must stay on the evening's record, not seed tomorrow.
      vi.setSystemTime(new Date(cutoff.getTime()-4.5*3600000));
      const afterMidnight=await runOfflineMaintenance(inputs(storage));
      expect(afterMidnight).toMatchObject({status:"ready",summary:{day:past.day,rows:[{completed:true,actionKey:previousKey}]}});
      expect(await repo.state()).toEqual(before);
      const tapAtNight={origin,actionKey:previousKey,deadline:Date.now()+6500,storage,nativeAllowed:()=>true};
      expect((await runColdWidgetPractice(tapAtNight)).status).toBe("saved");
      expect((await repo.loadToday()).day).toBe(past.day);
      expect((await repo.loadToday()).habits[0].completed).toBe(false);
      // Complete again to verify today's new generation still cannot overwrite this record.
      await repo.update(habitId,{completed:true,rating:4,memo:"어제의 기록"});
      const beforeCutoff=await repo.state();
      vi.setSystemTime(new Date(cutoff.getTime()+1000));
      const result=await runOfflineMaintenance(inputs(storage));
      if(result.status!=="ready"||!result.summary||!result.reminders)throw Error("new day missing");
      const today=await repo.loadToday();
      expect(today.day).not.toBe(past.day);
      expect(today.habits[0]).toMatchObject({completed:false,rating:0,memo:""});
      expect((await repo.load()).history[past.day][0]).toMatchObject({memo:"어제의 기록",rating:4,completed:true});
      expect(result.summary.rows[0]).toMatchObject({title:"독서",completed:false});
      expect(result.summary.rows[0].actionKey).not.toBe(previousKey);
      expect(result.summary.timezone).toBe(member?zone:Intl.DateTimeFormat().resolvedOptions().timeZone);
      expect(result.reminders.notifications).toHaveLength(8);
      expect(result.reminders.notifications[0].extra.day).toBe(today.day);
      const seeded=await repo.state();
      expect(seeded.outbox).toHaveLength(beforeCutoff.outbox.length+(member?1:0));
      const retry=await runOfflineMaintenance(inputs(storage));
      expect(result.backupPending).toBe(member?true:undefined);
      if(retry.status!=="ready")throw Error("retry projection missing");
      expect(retry.backupPending).toBe(member?true:undefined);
      expect(result.backupNewWork).toBe(member?true:undefined);
      expect(retry.backupNewWork).toBeUndefined();
      const {backupNewWork: _hint,...expectedRetry}=result;
      expect(retry).toEqual(expectedRetry);
      expect(await repo.state()).toEqual(seeded);
      const tap={origin,actionKey:previousKey,deadline:Date.now()+6500,storage,nativeAllowed:()=>true};
      expect((await runColdWidgetPractice(tap)).status).not.toBe("saved");
      const pressed=await runColdWidgetPractice({...tap,actionKey:result.summary.rows[0].actionKey!});
      expect(pressed.status).toBe("saved");
      expect((await repo.loadToday()).habits[0]).toMatchObject({completed:true,rating:5,memo:""});
      expect((await repo.state()).outbox).toHaveLength(seeded.outbox.length+(member?1:0));
      // Returning the clock to yesterday must not reset a prior record.
      vi.setSystemTime(new Date(cutoff.getTime()-60000));
      const backward=await runOfflineMaintenance(inputs(storage));
      expect(backward.status).toBe("ready");
      expect((await repo.loadToday()).habits[0]).toMatchObject({completed:true,rating:4,memo:"어제의 기록"});
      if(member)expect(values[VERIFIED_USER_KEY]).toBe(memberId);
    }finally{repo.close();}
  });
  it("recovers a lost daily-seed handoff from the unchanged durable queue",async()=>{
    const cutoff=localCutoff(true);
    vi.setSystemTime(new Date(cutoff.getTime()-60000));
    const {repo,storage}=await fixture(true);
    try {
      // Simulate previously backed-up records; only the new day creates work.
      await repo.mutate(s=>{s.outbox=[];s.cursor=1;s.sync={phase:"succeeded"};});
      const yesterday=await repo.loadToday();
      vi.setSystemTime(new Date(cutoff.getTime()+1000));
      let allowed=true;
      const original=LocalRepository.prototype.ensureDay;
      const spy=vi.spyOn(LocalRepository.prototype,"ensureDay").mockImplementation(async function(this:LocalRepository,guard,hydrated){
        await original.call(this,guard,hydrated);
        allowed=false; // renderer lease lost after the IndexedDB transaction
      });
      try {
        expect((await runOfflineMaintenance({...inputs(storage),nativeAllowed:()=>allowed})).status).not.toBe("ready");
      } finally {spy.mockRestore();}
      const saved=await repo.state();
      expect(saved.outbox).toHaveLength(1);
      const resumed=await runOfflineMaintenance(inputs(storage));
      expect(resumed).toMatchObject({status:"ready",backupPending:true});
      expect(resumed).not.toHaveProperty("backupNewWork");
      expect(await repo.state()).toEqual(saved);
      expect((await repo.load()).history[yesterday.day][0].memo).toBe("어제의 기록");
    }finally{repo.close();}
  });
  it("never creates a database or a missing/unhydrated member scope",async()=>{
    vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));
    const {storage}=identity(true);
    expect((await runOfflineMaintenance(inputs(storage))).status).not.toBe("ready");
    await vi.waitFor(async()=>expect(await indexedDB.databases()).toEqual([]));
    const member=new MemberRepository(memberId);
    try{
      await member.initialize();
      const before=await member.state();
      expect((await runOfflineMaintenance(inputs(storage))).status).not.toBe("ready");
      expect(await member.state()).toEqual(before);
    }finally{member.close();}
  });
  it("refuses an account switch or consent loss at the actual daily transaction",async()=>{
    vi.setSystemTime(new Date("2026-11-30T12:59:00Z"));
    const {repo,storage,values}=await fixture(true);
    try{
      const before=await repo.state();
      vi.setSystemTime(new Date("2026-11-30T13:00:01Z"));
      const original=LocalRepository.prototype.ensureDay;
      const spy=vi.spyOn(LocalRepository.prototype,"ensureDay").mockImplementation(function(this:LocalRepository,guard,hydrated){
        delete values[VERIFIED_USER_KEY];
        return original.call(this,guard,hydrated);
      });
      try{expect((await runOfflineMaintenance(inputs(storage))).status).not.toBe("ready");}
      finally{spy.mockRestore();}
      expect(await repo.state()).toEqual(before);
      values[VERIFIED_USER_KEY]=memberId;
      expect((await runOfflineMaintenance({...inputs(storage),reminders:false,widgetAllowed:()=>false})).status).not.toBe("ready");
      expect(await repo.state()).toEqual(before);
    }finally{repo.close();}
  });
  it("uses repeat days, independent wrap-up consent and explicit opt-out; corrupt preferences do not produce cancellation plans",async()=>{
    vi.setSystemTime(new Date(2026,10,30,5,0,1)); // Monday
    const {repo,storage,values}=await fixture(false);
    try {
      await repo.update(habitId,{repeatDays:[1],completed:false,rating:0});
      values[HABIT_REMINDER_OPT_IN_KEY]="0";
      values[WRAPUP_REMINDER_STORAGE_PREFIX+"guest"]=JSON.stringify({morning:{enabled:true,time:"10:30"}});
      const r=await runOfflineMaintenance({...inputs(storage),widgets:false,widgetAllowed:()=>false,exact:true});
      if(r.status!=="ready"||!r.reminders)throw Error("reminders-only missing");
      expect(r.summary).toBeUndefined();
      expect(r.reminders.enabled).toBe(true);
      expect(r.reminders.notifications.map(n=>n.extra.day)).toEqual(["2026-11-30","2026-12-07"]);
      expect(r.reminders.notifications.every(n=>n.extra.category==="wrapup"&&n.isExactNotification)).toBe(true);
      delete values[WRAPUP_REMINDER_STORAGE_PREFIX+"guest"];
      const off=await runOfflineMaintenance(inputs(storage));
      expect(off).toMatchObject({status:"ready",reminders:{enabled:false,notifications:[]}});
      values[HABIT_REMINDER_OPT_IN_KEY]="corrupt";
      const bad=await runOfflineMaintenance(inputs(storage));
      expect(bad.status).toBe("ready");
      if(bad.status==="ready")expect(bad.reminders).toBeUndefined();
      expect((await runOfflineMaintenance({...inputs(storage),origin:"https://not-local.invalid"})).status).not.toBe("ready");
    }finally{repo.close();}
  });
  it("does not overwrite an existing orphan daily entry when restoring missing day metadata", async()=>{
    vi.setSystemTime(new Date(2026,10,30,8));
    const {repo,storage}=await fixture(false);
    try {
      const day=dateKey(new Date());
      const key=entityKey("habit_entries",habitId,day);
      const original=(await repo.state()).entities[key];
      await repo.mutate(s=>{delete s.entities[entityKey("days",day,day)];});
      expect((await runOfflineMaintenance(inputs(storage))).status).toBe("ready");
      expect((await repo.state()).entities[key]).toEqual(original);
    }finally{repo.close();}
  });
});
