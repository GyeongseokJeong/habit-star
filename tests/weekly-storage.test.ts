import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LocalRepository } from "@/lib/habits/repository";
import { canConfirm, WeeklyBook, type WeeklyCommand } from "@/lib/habits/weekly";
import { addCalendarDays } from "@/lib/habits/record-day";
import { parseRestorableState } from "@/lib/habits/restore-backup";
import { calculateConstellationGrowth } from "@/lib/constellation/growth";
import { committedCollectionMilestone, lockedCollectionId } from "@/lib/constellation/collection-growth";
import { overlay } from "@/lib/habits/sync";
import { entityKey } from "@/lib/habits/domain";
const start = "2026-12-07", next = "2026-12-14";
let repo: LocalRepository;
const setDay = (key: string) => vi.setSystemTime(new Date(key+"T12:00:00"));
const settings = (id: string) => ({ id, title: "test", timeGroup: "day" as const, icon: "🌱", alarmEnabled: false });
const goal = { mode: "goal", n: 3, once: false } as const;
const limit = { mode: "limit", n: 2, once: true } as const;
const make = (habit: string, rule = goal as WeeklyRule) => repo.weekly({ type: "save", settings: settings(habit), rule }, start);
type WeeklyRule = NonNullable<Extract<WeeklyCommand,{type:"save"}>["rule"]>;
const add = (habit: string, day = start) => ({ type:"add", habit, day, id: crypto.randomUUID() } as const);
const read = async () => new WeeklyBook(await repo.state());
beforeEach(async () => {
  setDay(start);
  repo = new LocalRepository("guest:" + crypto.randomUUID(), () => [], { getItem: () => null });
  await repo.initialize();
});
afterEach(() => { repo.close(); vi.useRealTimers(); });

it("adds once per command, undoes its own unit, restores without a fake daily entry", async () => {
  const habit = crypto.randomUUID();
  await make(habit);
  const one = add(habit), two = add(habit);
  for (const cmd of [one, two, one]) await repo.weekly(cmd, start);
  expect((await read()).daily(habit,start)?.count).toBe(2);
  await repo.weekly({ type: "undo", habit, day: start, target: one.id }, start);
  expect((await repo.load()).habits).toEqual([]);
  const backup = await repo.exportBackup();
  expect(new WeeklyBook(parseRestorableState(backup, repo.scope)).daily(habit,start)?.active).toEqual([two.id]);
  expect(() => parseRestorableState(backup.replace('"n": 3','"n": 999'), repo.scope)).toThrow();
  expect(() => parseRestorableState(backup, "guest:other")).toThrow();
  await expect(repo.weekly(add(habit), start, () => false)).rejects.toThrow("account_changed");
  const revision = (await read()).daily(habit,start)!.revision;
  await repo.weekly({ type:"edit", habit, day:start, rating:5, memo:"keep", count:1, revision }, start);
  await expect(repo.weekly({ type:"edit", habit, day:start, rating:0, memo:"lost", count:0, revision }, start)).rejects.toThrow();
  expect((await read()).daily(habit,start)).toMatchObject({count:1,rating:5,memo:"keep"});
});

it("caps confirmations on the original Sunday, invalidates edits, respects the deadline and retains old ownership", async () => {
  const habits = Array.from({length:4}, () => crypto.randomUUID());
  for (const h of habits) await make(h, limit);
  await repo.chooseCollection("whale");
  setDay(next); await repo.ensureDay(); await repo.chooseCollection("deer");
  async function confirm() {
    const selected = (await read()).weeks(start,next).map(({habit,proof}) => ({habit,proof}));
    await repo.weekly({type:"confirm",week:start,selected},next);
  }
  const score = async () => calculateConstellationGrowth(await repo.load()).totalPoints;
  expect(await score()).toBe(0);
  await confirm(); await confirm();
  expect(await score()).toBe(3);
  expect(lockedCollectionId(await repo.state(),"2026-12-13")).toBe("whale");
  await repo.weekly(add(habits[0]),next);
  expect(await score()).toBe(3);
  await repo.weekly(add(habits[1]),next);
  expect(await score()).toBe(2);
  await confirm();
  expect(await score()).toBe(3);
  await repo.weekly({type:"archive",habit:habits[2]},next);
  expect(await score()).toBe(3);
  setDay("2026-12-21");
  await expect(repo.weekly(add(habits[0]),"2026-12-21")).rejects.toThrow("weekly_read_only");
  await expect(confirm()).rejects.toThrow("day_changed");
});

it("promotes one reservation at rollover and keeps the prior rule", async () => {
  const habit=crypto.randomUUID();
  await make(habit);
  const save = async (rule: WeeklyRule | null) => repo.weekly({type:"save",settings:settings(habit),rule,
    revision:(await read()).definition(habit,start)!.id},start);
  await save(null); await save(goal);
  expect((await read()).definition(habit,next)?.rule).toEqual(goal);
  await save(null);
  setDay(next); await repo.ensureDay(); await repo.ensureDay();
  expect((await repo.load()).habits.map(h=>h.id)).toEqual([habit]);
  expect((await read()).week(habit,start,next)?.rule).toEqual(goal);
  await repo.changeHabits(()=>[]); await repo.ensureDay();
  expect((await repo.load()).habits).toEqual([]);
});

it("merges pending operations with concurrent device additions and rejects incomplete confirmation", async () => {
  const habit=crypto.randomUUID();
  await make(habit);
  const state=await repo.state();
  expect(canConfirm(state,true)).toBe(false);
  const key=entityKey("days", start, start), base=structuredClone(state.entities[key]);
  await repo.weekly(add(habit),start);
  const local=(await repo.state()).entities[key];
  state.outbox=[{id:crypto.randomUUID(),changes:[{...local,base}]}];
  await repo.mutate(s=>{s.entities[key]=base;});
  await repo.weekly(add(habit),start);
  overlay(state,[{...(await repo.state()).entities[key],version:3}]);
  expect(new WeeklyBook(state).daily(habit,start)?.count).toBe(2);
});

it("reaches 600 with 175 practice days and 25 capped bonuses", async () => {
  const state=await repo.state();
  const habits = Array.from({length:4}, () => crypto.randomUUID());
  state.entities={};
  let seq=0;
  for(let i=0;i<175;i++){
    const day=addCalendarDays(next,i);
    const facts: Record<string,unknown>={};
    const fact=(habit:string, item:object, date=day) => {
      const id=crypto.randomUUID();
      facts[id]={...item,id,habit,day,zone:"UTC",at:date+"T10:00:00.000Z",seq:++seq};
    };
    if(!i) habits.forEach((h,n)=>fact(h,{type:"define",settings:settings(h),rule:n ? limit : goal}));
    fact(habits[0],{type:"practice",add:true,remove:[]});
    if(i%7===6) for (const h of habits.slice(1)) fact(h,{type:"confirm",
      proof:[addCalendarDays(day,-6),"limit",2,1,...Array(7).fill("")].join("|")},addCalendarDays(day,1));
    const key=entityKey("days",day,day);
    state.entities[key]={key,day,id:day,kind:"days",deleted:false,version:1,data:{weeklyV1:facts}};
  }
  expect(committedCollectionMilestone(state)).toBe(600);
});
