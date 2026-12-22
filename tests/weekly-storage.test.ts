import { describeWeek } from "@/lib/habits/detail-week";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { reviewRows } from "@/lib/habits/review";
import { LocalRepository } from "@/lib/habits/repository";
import { canConfirm, WeeklyBook, type WeeklyCommand } from "@/lib/habits/weekly";
import { addCalendarDays } from "@/lib/habits/record-day";
import { inspectPortableBackup } from "@/lib/habits/backup-file";
import { parseRestorableState } from "@/lib/habits/restore-backup";
import { calculateConstellationGrowth } from "@/lib/constellation/growth";
import { committedCollectionMilestone, lockedCollectionId } from "@/lib/constellation/collection-growth";
import { overlay } from "@/lib/habits/sync";
import { entityKey } from "@/lib/habits/domain";
const start = "2026-12-07",
  next = "2026-12-14";
let repo: LocalRepository;
const setDay = (key: string) => vi.setSystemTime(new Date(key + "T12:00:00"));
const settings = (id: string) => ({
  id,
  title: "test",
  timeGroup: "day" as const,
  icon: "🌱",
  alarmEnabled: false,
});
const goal = { mode: "goal", n: 3, once: false } as const;
const limit = { mode: "limit", n: 2, once: true } as const;
const make = (habit: string, rule = goal as WeeklyRule) =>
  repo.weekly({ type: "save", settings: settings(habit), rule }, start);
type WeeklyRule = NonNullable<Extract<WeeklyCommand, { type: "save" }>["rule"]>;
const add = (habit: string, day = start) =>
  ({ type: "add", habit, day, id: crypto.randomUUID() }) as const;
const read = async () => new WeeklyBook(await repo.state());
beforeEach(async () => {
  setDay(start);
  repo = new LocalRepository("guest:" + crypto.randomUUID(), () => [], { getItem: () => null });
  await repo.initialize();
});
afterEach(() => {
  repo.close();
  vi.useRealTimers();
});

it("restores an unchecked one-a-day goal only at the original revision", async () => {
  const habit = crypto.randomUUID();
  await make(habit, { ...goal, once: true });
  const day = start;
  const daily = async () => (await read()).daily(habit, day)!;
  const revision = (await daily()).revision;
  await repo.weekly({ type: "edit", habit, day, revision, rating: 4, count: 1, memo: "산책" }, day);
  await repo.weekly({ type: "undo", habit, day, target: (await daily()).active[0] }, day);
  const removed = await daily();
  expect(removed).toMatchObject({ count: 0, rating: 0, memo: "산책" });
  const restore = { revision: removed.revision, rating: 4 };
  const cmd = { ...add(habit), restore };
  await repo.weekly(cmd, day);
  await repo.weekly(cmd, day);
  expect(await daily()).toMatchObject({ count: 1, active: [cmd.id], rating: 4, memo: "산책" });
  await repo.weekly({ type: "undo", habit, day, target: cmd.id }, day);
  await expect(repo.weekly({ ...add(habit), restore }, day)).rejects.toThrow("weekly_stale");
  expect(await daily()).toMatchObject({ count: 0, rating: 0, memo: "산책" });
});

it("adds once per command, undoes its own unit, restores without a fake daily entry", async () => {
  const habit = crypto.randomUUID();
  await make(habit);
  const one = add(habit),
    two = add(habit);
  for (const cmd of [one, two, one]) await repo.weekly(cmd, start);
  expect((await read()).daily(habit, start)?.count).toBe(2);
  await repo.weekly({ type: "undo", habit, day: start, target: one.id }, start);
  expect((await repo.load()).habits).toEqual([]);
  const backup = await repo.exportBackup();
  expect(JSON.parse(backup).format).toBe("byeolharu-backup-v3");
  expect(inspectPortableBackup(backup.replace(repo.scope, "guest"), "guest")).toMatchObject({
    weeklyCount: 1,
    weeklyEntries: 1,
  });
  expect(new WeeklyBook(parseRestorableState(backup, repo.scope)).daily(habit, start)?.active).toEqual([
    two.id,
  ]);
  expect(() => parseRestorableState(backup.replace('"n": 3', '"n": 999'), repo.scope)).toThrow();
  expect(() => parseRestorableState(backup, "guest:other")).toThrow();
  await expect(repo.weekly(add(habit), start, () => false)).rejects.toThrow("account_changed");
  const revision = (await read()).daily(habit, start)!.revision;
  await repo.weekly(
    { type: "edit", habit, day: start, rating: 5, memo: "keep", count: 1, revision },
    start,
  );
  await expect(
    repo.weekly({ type: "edit", habit, day: start, rating: 0, memo: "lost", count: 0, revision }, start),
  ).rejects.toThrow();
  expect((await read()).daily(habit, start)).toMatchObject({ count: 1, rating: 5, memo: "keep" });
});

it("caps confirmations on the original Sunday, invalidates edits, respects the deadline and retains old ownership", async () => {
  const habits = Array.from({ length: 4 }, () => crypto.randomUUID());
  for (const h of habits) await make(h, limit);
  await repo.chooseCollection("whale");
  setDay(next);
  await repo.ensureDay();
  await repo.chooseCollection("deer");
  async function confirm() {
    const selected = (await read()).weeks(start, next).map(({ habit, proof }) => ({ habit, proof }));
    await repo.weekly({ type: "confirm", week: start, selected }, next);
  }
  const score = async () => calculateConstellationGrowth(await repo.load()).totalPoints;
  expect(await score()).toBe(0);
  await confirm();
  await confirm();
  expect(await score()).toBe(3);
  expect(lockedCollectionId(await repo.state(), "2026-12-13")).toBe("whale");
  await repo.weekly(add(habits[0], "2026-12-13"), next);
  expect(await score()).toBe(3);
  await repo.weekly(add(habits[1], "2026-12-13"), next);
  expect(await score()).toBe(2);
  await confirm();
  expect(await score()).toBe(3);
  await repo.weekly({ type: "archive", habit: habits[2] }, next);
  expect(await score()).toBe(3);
  setDay("2026-12-21");
  await expect(repo.weekly(add(habits[0]), "2026-12-21")).rejects.toThrow("weekly_read_only");
  await expect(confirm()).rejects.toThrow("day_changed");
});

it("promotes one reservation at rollover and keeps the prior rule", async () => {
  const habit = crypto.randomUUID();
  await make(habit);
  const save = async (rule: WeeklyRule | null) =>
    repo.weekly(
      {
        type: "save",
        settings: settings(habit),
        rule,
        revision: (await read()).definition(habit, start)!.id,
      },
      start,
    );
  await save(null);
  await save(goal);
  expect((await read()).definition(habit, next)?.rule).toEqual(goal);
  await save(null);
  setDay(next);
  await repo.ensureDay();
  await repo.ensureDay();
  expect((await repo.load()).habits.map((h) => h.id)).toEqual([habit]);
  expect((await read()).week(habit, start, next)?.rule).toEqual(goal);
  await repo.changeHabits(() => []);
  await repo.ensureDay();
  expect((await repo.load()).habits).toEqual([]);
});

it("merges pending operations with concurrent device additions and rejects incomplete confirmation", async () => {
  const habit = crypto.randomUUID();
  await make(habit);
  const state = await repo.state();
  expect(canConfirm(state, true)).toBe(false);
  const key = entityKey("days", start, start),
    base = structuredClone(state.entities[key]);
  await repo.weekly(add(habit), start);
  const local = (await repo.state()).entities[key];
  state.outbox = [{ id: crypto.randomUUID(), changes: [{ ...local, base }] }];
  await repo.mutate((s) => {
    s.entities[key] = base;
  });
  await repo.weekly(add(habit), start);
  overlay(state, [{ ...(await repo.state()).entities[key], version: 3 }]);
  expect(new WeeklyBook(state).daily(habit, start)?.count).toBe(2);
});

it("reaches 600 with 175 practice days and 25 capped bonuses", async () => {
  const state = await repo.state();
  const habits = Array.from({ length: 4 }, () => crypto.randomUUID());
  state.entities = {};
  let seq = 0;
  for (let i = 0; i < 175; i++) {
    const day = addCalendarDays(next, i);
    const facts: Record<string, unknown> = {};
    const fact = (habit: string, item: object, date = day) => {
      const id = crypto.randomUUID();
      facts[id] = { ...item, id, habit, day, zone: "UTC", at: date + "T10:00:00.000Z", seq: ++seq };
    };
    if (!i)
      habits.forEach((h, n) =>
        fact(h, { type: "define", settings: settings(h), rule: n ? limit : goal }),
      );
    fact(habits[0], { type: "practice", add: true, remove: [] });
    if (i % 7 === 6)
      for (const h of habits.slice(1))
        fact(
          h,
          {
            type: "confirm",
            proof: [addCalendarDays(day, -6), "limit", 2, 1, ...Array(7).fill("")].join("|"),
          },
          addCalendarDays(day, 1),
        );
    const key = entityKey("days", day, day);
    state.entities[key] = {
      key,
      day,
      id: day,
      kind: "days",
      deleted: false,
      version: 1,
      data: { weeklyV1: facts },
    };
  }
  expect(committedCollectionMilestone(state)).toBe(600);
  const today = addCalendarDays(next, 175);
  const sunday = addCalendarDays(next, 174);
  setDay(today);
  await repo.mutate((s) => {
    s.entities = state.entities;
  });
  await repo.ensureDay();
  await repo.observeCollectionMilestone();
  const prior = (await read()).daily(habits[0], sunday)!;
  await repo.weekly({ type: "undo", habit: habits[0], day: sunday, target: prior.active[0] }, today);
  const restored = parseRestorableState(await repo.exportBackup(), repo.scope);
  expect(restored.entities[entityKey("days", today, today)].data).toMatchObject({
    constellationPeak: 600,
    guestPeakInputs: { seq, daily: {} },
  });
  expect(committedCollectionMilestone(restored)).toBe(0);
});

it("issues scoped widget handles, withholds limits by default and rejects reused handles", async () => {
  const { buildWidgetActionProjection } = await import("@/lib/habits/widget-summary");
  const { recoverableWidgetProjection, recoverWidgetPracticeCommand } =
    await import("@/lib/habits/widget-command-recovery");
  const { newWidgetCommandGeneration } = await import("@/lib/habits/widget-command-recovery");
  repo.close();
  repo = new LocalRepository("guest", () => [], { getItem: () => null });
  await repo.initialize();
  const habit = crypto.randomUUID(),
    hidden = crypto.randomUUID();
  await make(habit);
  await make(hidden, limit);
  const initial = await repo.load();
  const projection = buildWidgetActionProjection(initial, null);
  expect(projection.summary?.rows).toHaveLength(1);
  const generation = newWidgetCommandGeneration(projection.summary!);
  const signed = await recoverableWidgetProjection(projection, generation);
  const key = signed.summary!.rows[0].actionKey!;
  const command = await recoverWidgetPracticeCommand(initial, null, key, generation);
  expect(command?.habitId).toBe(habit);
  expect(await repo.applyWidgetPractice(command!)).toBe("saved");
  expect(await repo.applyWidgetPractice(command!)).toBe("stale");
  expect((await read()).daily(habit, start)).toMatchObject({ count: 1, rating: 0 });
  const { commands } = buildWidgetActionProjection(await repo.load(), null);
  const undo = [...commands.values()].find((c) => !c.completed)!;
  expect(await repo.applyWidgetPractice(undo)).toBe("saved");
  expect((await read()).daily(habit, start)?.count).toBe(0);
  const consent = async (widget: boolean) =>
    repo.weekly(
      {
        type: "save",
        settings: { ...settings(hidden), widget },
        revision: (await read()).definition(hidden, start)!.id,
        rule: limit,
      },
      start,
    );
  await consent(true);
  const limitAction = [...buildWidgetActionProjection(await repo.load(), null).commands.values()].find(
    (c) => c.habitId === hidden,
  )!;
  await consent(false);
  expect(await repo.applyWidgetPractice(limitAction)).toBe("stale");
  expect(buildWidgetActionProjection(await repo.load(), null).summary?.rows).toHaveLength(1);
  await repo.clear();
});

it("schedules goal days only, restores remaining future reminders on correction, and anonymizes a single close", async () => {
  const { weeklyAlarms, WEEKLY_CLOSE } = await import("@/lib/habits/weekly-reminders");
  const { buildScopedReminderPlan } = await import("../mobile/notifications/scoped-reminder-runtime.js");
  const { toNativeNotification } = await import("../mobile/notifications/reminder-plan.js");
  const habit = crypto.randomUUID();
  for (const id of [habit, crypto.randomUUID(), crypto.randomUUID()]) {
    const isGoal = id === habit;
    await repo.weekly(
      {
        type: "save",
        settings: {
          ...settings(id),
          title: isGoal ? "운동" : "private",
          scheduledTime: "18:00",
          repeatDays: [1, 3, 5],
          alarmEnabled: true,
        },
        rule: isGoal ? { ...goal, n: 1 } : limit,
      },
      start,
    );
  }
  const get = async () => weeklyAlarms(await repo.load());
  const plan = async () =>
    buildScopedReminderPlan(
      { day: start, habits: [], weeklyReminders: await get() },
      { scope: "guest" },
    );
  expect((await get()).find((a) => a.id === habit)?.eligibleDays).toEqual([
    start,
    "2026-12-09",
    "2026-12-11",
    next,
  ]);
  const cmd = add(habit);
  await repo.weekly(cmd, start);
  expect((await get()).find((a) => a.id === habit)?.eligibleDays).toEqual([next]);
  await repo.weekly({ type: "undo", habit, day: start, target: cmd.id }, start);
  const alarms = (await plan()).notifications;
  expect(alarms.filter((a) => a.habitId === habit)).toHaveLength(4);
  const close = alarms.filter((a) => a.habitId === WEEKLY_CLOSE);
  expect(close).toHaveLength(1);
  const native = toNativeNotification(close[0], "guest");
  expect(native.body).toContain("지난주");
  expect(JSON.stringify(native)).not.toMatch(/private|오늘의 작은 실천/);
});

it("binds an unchanged zero count to explicit evidence and rejects moving a confirmed Sunday into a locked date", async () => {
  const habit = crypto.randomUUID();
  await make(habit, limit);
  const day = "2026-12-13";
  setDay(day);
  const cmd = add(habit,day);
  await repo.weekly(cmd, day);
  setDay(next);
  await repo.ensureDay();
  const w = (await read()).week(habit, start, next)!;
  await repo.weekly({ type: "confirm", week: start, selected: [{ habit, proof: w.proof }] }, next);
  await repo.weekly(
    {
      type: "edit",
      habit,
      day,
      count: 1,
      rating: 0,
      memo: "note",
      revision: w.days[6]!.revision,
    },
    next,
  );
  expect((await read()).week(habit, start, next)?.eligible).toBe(1);
  await repo.weekly({ type: "undo", habit, day, target: cmd.id }, next);
  await expect(repo.weekly(add(habit, "2026-12-10"), next)).rejects.toThrow("weekly_read_only");
  expect((await read()).week(habit, start, next)).toMatchObject({
    eligible: 0,
    status: "pending",
    count: 0,
  });
  await expect(
    repo.weekly({ type: "confirm", week: start, selected: [{ habit, proof: w.proof }] }, next),
  ).rejects.toThrow("weekly_stale");
});

it("uses one durable command for the transition and cancels a pending conversion on daily deletion", async () => {
  const habit = crypto.randomUUID();
  const deleted = crypto.randomUUID();
  for (const id of [habit, deleted]) {
    await repo.create({ ...settings(id), rating: 0, completed: false, memo: "", repeatDays: [1] });
    await repo.weekly(
      { type: "save", settings: { ...settings(id), repeatDays: [3] }, rule: goal, fromDaily: true },
      start,
    );
  }
  expect((await repo.load()).habits.find((h) => h.id === habit)?.repeatDays).toEqual([1]);
  await repo.weekly({ type: "archive", habit: deleted }, start);
  setDay(next);
  await repo.ensureDay();
  expect((await repo.load()).habits).toEqual([]);
  expect((await read()).weeks(next, next).map((w) => w.habit)).toEqual([habit]);
  expect((await repo.load()).history[start].some((h) => h.id === habit)).toBe(true);
});

it("round-trips canonical outbox requests through JSON and rejects an incomplete ACK without dropping a retry", async () => {
  const { acknowledge } = await import("@/lib/habits/sync");
  const member = new LocalRepository("member:" + crypto.randomUUID(), () => [], { getItem: () => null });
  try {
    await member.initialize();
    await member.mutate((s) => {
      s.hydrated = true;
    });
    await member.ensureDay();
    const habit = crypto.randomUUID();
    await member.weekly(
      { type: "save", settings: { ...settings(habit), scheduledTime: undefined }, rule: goal },
      start,
    );
    const state = await member.state();
    const op = state.outbox.at(-1)!;
    await expect(
      member.mutate((s) => acknowledge(s, op, { status: "applied", entities: [], revision: 1 })),
    ).rejects.toThrow("weekly_ack_incomplete");
    expect((await member.state()).outbox.at(-1)).toEqual(op);
    const rows = JSON.parse(JSON.stringify(op.changes.map((c) => ({ ...c, version: 2 }))));
    await member.mutate((s) => acknowledge(s, op, { status: "applied", entities: rows, revision: 2 }));
    expect((await member.state()).outbox.find((x) => x.id === op.id)).toBeUndefined();
  } finally {
    member.close();
  }
});

it.each([goal, limit])("plans only the effective days when daily becomes $mode", async (target) => {
  const { weeklyAlarms } = await import("@/lib/habits/weekly-reminders");
  const { buildScopedReminderPlan } = await import("../mobile/notifications/scoped-reminder-runtime.js");
  const id = crypto.randomUUID();
  const daily = { ...settings(id), alarmEnabled: true, scheduledTime: "13:00", repeatDays: [2, 4] };
  await repo.create({ ...daily, rating: 0, completed: false, memo: "" });
  await repo.weekly(
    { type: "save", fromDaily: true, settings: { ...daily, repeatDays: [1] }, rule: target },
    start,
  );
  const s = await repo.load();
  const plan = buildScopedReminderPlan({ ...s, weeklyReminders: weeklyAlarms(s) }, { scope: "guest" });
  expect(plan.notifications.filter((n) => n.habitId === id).map((n) => n.day)).toEqual([
    "2026-12-08",
    "2026-12-10",
    ...(target.mode === "goal" ? [next] : []),
  ]);
});

it.each([goal, null])(
  "keeps last week's anonymous close across a limit conversion to %o",
  async (target) => {
    const { weeklyAlarms } = await import("@/lib/habits/weekly-reminders");
    const { buildScopedReminderPlan } =
      await import("../mobile/notifications/scoped-reminder-runtime.js");
    const id = crypto.randomUUID();
    const data = { ...settings(id), scheduledTime: "17:00", repeatDays: [1], alarmEnabled: true };
    await repo.weekly({ type: "save", settings: data, rule: limit }, start);
    const revision = (await read()).definition(id, start)!.id;
    await repo.weekly({ type: "save", settings: data, rule: target, revision }, start);
    for (const day of [start, next]) {
      setDay(day);
      await repo.ensureDay();
      const s = await repo.load();
      const { notifications } = buildScopedReminderPlan(
        { ...s, weeklyReminders: weeklyAlarms(s) },
        { scope: "guest" },
      );
      const closes = notifications.filter((n) => n.weeklyClose && n.day === next);
      expect(closes).toHaveLength(1);
      expect(closes[0].title).toBe("지난주 기록 확인");
      expect(notifications.filter((n) => n.habitId === id && n.day === next)).toHaveLength(1);
    }
    const proof = (await read()).week(id, start, next)!.proof;
    await repo.weekly({ type: "confirm", week: start, selected: [{ habit: id, proof }] }, next);
    expect(
      weeklyAlarms(await repo.load()).some((a) => a.weeklyClose && a.eligibleDays.includes(next)),
    ).toBe(false);
  },
);

it("caps a goal across days inside the write, keeps retries idempotent and reopens on correction", async () => {
  const habit = crypto.randomUUID();
  await make(habit);
  await repo.weekly(add(habit), start);
  const revision = (await read()).daily(habit, start)!.revision;
  const tomorrow = addCalendarDays(start, 1);
  setDay(tomorrow);
  await repo.ensureDay();
  await repo.weekly(add(habit, tomorrow), tomorrow);
  const last = add(habit, tomorrow);
  await repo.weekly(last, tomorrow);
  await repo.weekly(last, tomorrow);
  await expect(repo.weekly(add(habit, tomorrow), tomorrow)).rejects.toThrow("weekly_goal_reached");
  const edit = { type: "edit", day: start, habit, revision, count: 2, rating: 0, memo: "" } as const;
  await expect(repo.weekly(edit, tomorrow)).rejects.toThrow("weekly_goal_reached");
  expect((await read()).week(habit, start, tomorrow)?.count).toBe(3);
  await repo.weekly({ ...edit, count: 0 }, tomorrow);
  expect((await read()).week(habit, start, tomorrow)?.status).toBe("progress");
  await repo.weekly(add(habit, tomorrow), tomorrow);
  setDay(next);
  await repo.ensureDay();
  await repo.weekly(add(habit, next), next);
  expect((await read()).week(habit, next, next)?.count).toBe(1);
});

it("keeps legacy over-target counts on memo edits and never caps limit events", async () => {
  const habit = crypto.randomUUID();
  await make(habit, { ...goal, n: 4 });
  for (let i = 0; i < 4; i++) await repo.weekly(add(habit), start);
  await repo.mutate(state => {
    const data = state.entities[entityKey("days", start, start)].data;
    const facts = data.weeklyV1 as Record<string, { type: string; rule?: WeeklyRule }>;
    Object.values(facts).find(f => f.type === "define")!.rule = goal;
  });
  const edit = async (count: number) => repo.weekly({
    type: "edit", habit, day: start, count, rating: 0, memo: "기존 기록",
    revision: (await read()).daily(habit, start)!.revision,
  }, start);
  await edit(4);
  expect(describeWeek({book: await read(), item: {...settings(habit),weekly:true},history:{},today:start},start))
    .toMatchObject({count:4,target:3,status:"초과 달성",message:"목표보다 1회 더 했어요"});
  expect((await read()).daily(habit, start)).toMatchObject({ count: 4, memo: "기존 기록" });
  await expect(edit(5)).rejects.toThrow("weekly_goal_reached");
  await edit(2);
  expect((await read()).week(habit, start, start)?.status).toBe("progress");
  const limited = crypto.randomUUID();
  await make(limited, { mode: "limit", n: 0, once: false });
  await repo.weekly(add(limited), start);
  await repo.weekly(add(limited), start);
  expect((await read()).week(limited, start, start)).toMatchObject({ status: "over", count: 2 });
});

it("shows a single finished widget row and permits only undo for today's goal", async () => {
  const { buildWidgetActionProjection } = await import("@/lib/habits/widget-summary");
  const { validateWidgetPractice } = await import("@/lib/habits/widget-practice");
  repo.close();
  repo = new LocalRepository("guest", () => [], { getItem: () => null });
  await repo.initialize();
  const habit = crypto.randomUUID();
  await make(habit, { ...goal, n: 1 });
  await repo.weekly(add(habit), start);
  const snapshot = await repo.load();
  const { commands, summary } = buildWidgetActionProjection(snapshot, null);
  expect(summary?.rows).toMatchObject([{ completed: true, title: "test · 1/1 달성" }]);
  const undo = [...commands.values()][0];
  expect(undo.completed).toBe(false);
  expect(validateWidgetPractice({ ...undo, completed: true, expectedCompleted: false }, "guest", start, snapshot.state, false)).toMatchObject({ kind: "stale" });
  expect(await repo.applyWidgetPractice(undo)).toBe("saved");
  await repo.weekly(add(habit), start);
  setDay(addCalendarDays(start, 1));
  await repo.ensureDay();
  const nextDay = buildWidgetActionProjection(await repo.load(), null);
  expect(nextDay.commands.size).toBe(0);
  expect(nextDay.summary?.rows[0]).toMatchObject({ completed: true });
  expect(nextDay.summary?.rows[0].actionKey).toBeUndefined();
});

it("preserves anytime daily and weekly settings across day changes, backup and restore", async () => {
  const daily = crypto.randomUUID(), weekly = crypto.randomUUID();
  const flexible = { ...settings(daily), anytime:true, scheduledTime:"08:30", alarmEnabled:true };
  await repo.changeHabits(() => [{...flexible, completed:false, rating:0, memo:""}]);
  await repo.weekly({type:"save",settings:{...settings(weekly),anytime:true},rule:goal},start);
  await repo.weekly(add(weekly), start);
  await repo.changeHabits(rows=>rows.map(row=>({...row,completed:true})));
  setDay("2026-12-08");
  await repo.ensureDay();
  const backup = await repo.exportBackup();
  const result = parseRestorableState(backup,repo.scope);
  expect(result.entities[entityKey("habit_entries",daily,start)].data).toMatchObject({anytime:true,completed:true});
  expect(result.entities[entityKey("habit_entries",daily,"2026-12-08")].data).toMatchObject({anytime:true,completed:false,scheduledTime:"08:30"});
  expect(new WeeklyBook(result).definition(weekly,start)?.settings.anytime).toBe(true);
  expect(new WeeklyBook(result).daily(weekly,start)?.count).toBe(1);
  await repo.changeHabits(rows=>rows.map(row=>({...row,anytime:false})));
  const reverted = await repo.state();
  const key = entityKey("habits",daily);
  const fixed = reverted.entities[key];
  expect(fixed.data.anytime).toBe(false);
  // A stale cloud pull must not overwrite an offline change back to a fixed tab.
  const base = result.entities[key];
  reverted.outbox = [{id:crypto.randomUUID(),changes:[{...fixed,base}]}];
  overlay(reverted,[{...base,version:base.version+1,data:{...base.data,title:"다른 기기에서 수정"}}]);
  expect(reverted.entities[key].data).toMatchObject({anytime:false,title:"다른 기기에서 수정"});
  expect(()=>parseRestorableState(backup.replace(/"anytime":\s*true/g,'"anytime":"yes"'),repo.scope)).toThrow();
});

it("keeps widget, reminders and weekly totals consistent across remote add, replay and undo", async () => {
  const { buildWidgetActionProjection } = await import("@/lib/habits/widget-summary");
  const { weeklyAlarms } = await import("@/lib/habits/weekly-reminders");
  const { validateWidgetPractice } = await import("@/lib/habits/widget-practice");
  const habit = crypto.randomUUID();
  await repo.weekly({
    type: "save",
    settings: { ...settings(habit), alarmEnabled: true, scheduledTime: "18:00", repeatDays: [1, 3, 5] },
    rule: { ...goal, n: 2 },
  }, start);
  const key = entityKey("days", start, start);
  const base = structuredClone((await repo.state()).entities[key]);
  await repo.weekly(add(habit), start);
  const local = await repo.load();
  local.state.outbox = [{ id: crypto.randomUUID(), changes: [{ ...local.state.entities[key], base }] }];
  const project = () => buildWidgetActionProjection(local, null);
  const dates = () => weeklyAlarms(local).find(a => a.id === habit)?.eligibleDays;
  const initial = project();
  const staleAdd = [...initial.commands.values()].find(command => command.completed)!;
  expect(staleAdd).toBeDefined();
  // Monday already has a local record. Only future reminders can return.
  const remaining = ["2026-12-09", "2026-12-11", next];
  expect(dates()).toEqual(remaining);
  // Build another device's day from the common base, without the local pending add.
  await repo.mutate(state => { state.entities[key] = structuredClone(base); });
  const remote = add(habit);
  await repo.weekly(remote, start);
  const incoming = { ...(await repo.state()).entities[key], version: 3 };
  for (let attempt = 0; attempt < 2; attempt++) {
    overlay(local.state, [structuredClone(incoming)]);
    expect(new WeeklyBook(local.state).daily(habit, start)?.count).toBe(2);
    expect(project().summary?.rows).toMatchObject([{ completed: true, title: "test · 2/2 달성" }]);
    expect(dates()).toEqual([next]);
    expect(validateWidgetPractice(staleAdd, "guest", start, local.state, false)).toMatchObject({ kind: "stale" });
  }
  await repo.weekly({ type: "undo", habit, day: start, target: remote.id }, start);
  overlay(local.state, [{ ...(await repo.state()).entities[key], version: 4 }]);
  expect(new WeeklyBook(local.state).daily(habit, start)?.count).toBe(1);
  expect(project().summary?.rows[0]).toMatchObject({ completed: false, title: "test · 1/2" });
  expect(dates()).toEqual(remaining);
});

it("rejects a locked move atomically and invalidates proof on Sunday edits", async()=>{
 const habit=crypto.randomUUID();
 await make(habit,limit);
 await repo.weekly(add(habit),start);
 setDay(next);
 const week=()=>read().then(book=>book.week(habit,start,next)!);
 const {proof}=await week();
 await repo.weekly({type:"confirm",week:start,selected:[{habit,proof}]},next);
 const shiftDay={type:"correctLimit",week:start,habit,proof,confirmed:true,counts:[1,0,0,0,0,0,1]} as const;
 await expect(repo.weekly({...shiftDay,counts:[1,0,0,0,0,0,2]},next)).rejects.toThrow("invalid_weekly");
 await expect(repo.weekly({...shiftDay,counts:[0,0,0,0,0,0,1]},next)).rejects.toThrow("weekly_read_only");
 expect((await week()).eligible).toBe(1);
 await repo.weekly({...shiftDay,counts:[...shiftDay.counts]},next);
 const moved=await week();
 expect(moved.days.map(d=>d?.count)).toEqual(shiftDay.counts);
 expect(moved.status).toBe("pending");
 expect(moved.proof).not.toBe(proof);
 await expect(repo.weekly({...shiftDay,counts:[1,0,0,0,0,0,0]},next)).rejects.toThrow("weekly_stale");
 expect((await week()).proof).toBe(moved.proof);
 await repo.weekly({...shiftDay,proof:moved.proof,confirmed:false,counts:[1,0,0,0,0,0,0]},next);
 const corrected=await week();
 expect(corrected.days[6]).toMatchObject({count:0,explicitZero:true});
 expect(corrected.days[5]?.explicitZero).toBe(false);
 expect(corrected.status).toBe("pending");
});
it("edits repeated daily counts without overwriting memos and enforces expiry",async()=>{
 const habit=crypto.randomUUID();
 await make(habit,{...limit,once:false});
 const rev=(await read()).daily(habit,start)!.revision;
 await repo.weekly({type:"edit",day:start,habit,count:2,memo:"저녁",rating:0,revision:rev},start);
 setDay(next);
 const get=async()=> (await read()).week(habit,start,next)!;
 const cmd={type:"correctLimit" as const,week:start,habit,proof:(await get()).proof,confirmed:false,counts:[2,0,0,0,0,0,2]};
 await repo.weekly(cmd,next);
 expect((await get()).status).toBe("over");
 expect((await get()).days[0]?.memo).toBe("저녁");
 const expired=addCalendarDays(next,1);
 setDay(expired);
 await expect(repo.weekly({...cmd,proof:(await get()).proof},expired)).rejects.toThrow("weekly_read_only");
});


it("allows the first check only once even for repeatable goals across concurrent views", async()=>{
 const habit=crypto.randomUUID();
 await make(habit);
 const firstProof=(await read()).week(habit,start,start)!.proof;
 const command={...add(habit),firstProof};
 await repo.weekly(command,start);
 await repo.weekly(command,start);
 await expect(repo.weekly({...add(habit),firstProof},start)).rejects.toThrow("weekly_stale");
 expect((await read()).week(habit,start,start)?.count).toBe(1);
});

it("checks the record boundary, account and version at commit and credits yesterday's card",async()=>{
 const id=crypto.randomUUID();
 const patch={completed:true,rating:3,memo:"어제"};
 await repo.changeHabits(()=>[{...settings(id),completed:false,rating:0,memo:""}]);
 await repo.chooseCollection("whale");
 const key=entityKey("habit_entries",id,start);
 const base=(await repo.state()).entities[key];
 const tomorrow=addCalendarDays(start,1);
 setDay(tomorrow);await repo.ensureDay();await repo.chooseCollection("deer");
 await expect(repo.correctDaily(base,patch,tomorrow,()=>false)).rejects.toThrow("account_changed");
 await repo.correctDaily(base,patch,tomorrow);
 await expect(repo.correctDaily(base,patch,tomorrow)).rejects.toThrow("record_stale");
 expect(lockedCollectionId(await repo.state(),start)).toBe("whale");
 const saved=await repo.state();
 expect(saved.entities[key].data).toMatchObject(patch);
 vi.setSystemTime(new Date("2026-12-09T05:00:00"));
 await expect(repo.correctDaily(saved.entities[key],patch,tomorrow)).rejects.toThrow("day_changed");
 await expect(repo.correctDaily(saved.entities[key],patch,"2026-12-09")).rejects.toThrow("record_locked");
 expect((await repo.state()).outbox).toEqual(saved.outbox);
});

it("leaves a missed confirmation unconfirmed at Tuesday 05:00, including zero", async()=>{
 const habit=crypto.randomUUID();
 await make(habit,limit);
 const tue=addCalendarDays(next,1);
 const w=(await read()).week(habit,start,next)!;
 expect(w.status).toBe("pending");
 setDay(tue);
 expect((await read()).week(habit,start,tue)?.status).toBe("unconfirmed");
 await expect(repo.weekly({type:"confirm",week:start,selected:[{habit,proof:w.proof}]},tue)).rejects.toThrow("weekly_incomplete");
});

it("keeps an offline correction and its dated owner together across the cutoff and a delayed receipt", async () => {
  const { acknowledge } = await import("@/lib/habits/sync");
  const scope = "member:" + crypto.randomUUID();
  const open = () => new LocalRepository(scope, () => [], { getItem: () => null });
  let member = open();
  try {
    await member.initialize();
    await member.mutate(s => {
      s.hydrated = true;
      s.timezone = "Asia/Seoul";
    });
    vi.setSystemTime(new Date("2026-12-07T12:00:00+09:00"));
    await member.ensureDay();
    const id = crypto.randomUUID();
    await member.changeHabits(() => [{ ...settings(id), completed: false, rating: 0, memo: "" }]);
    await member.chooseCollection("whale");
    vi.setSystemTime(new Date("2026-12-09T04:59:59+09:00"));
    await member.ensureDay();
    await member.chooseCollection("deer");
    const key = entityKey("habit_entries", id, start);
    const snapshot = await member.state();
    const patch = { completed: true, rating: 0, memo: "확인" };
    await member.correctDaily(snapshot.entities[key], patch, "2026-12-08");
    const queued = await member.state();
    expect(queued.outbox).toHaveLength(snapshot.outbox.length + 1);
    const op = queued.outbox.at(-1)!;
    expect(op.changes.map(c=>c.key)).toEqual(expect.arrayContaining([key, entityKey("days", start, start)]));
    member.close();
    vi.setSystemTime(new Date("2026-12-09T05:00:00+09:00"));
    member = open();
    await member.initialize();
    await member.ensureDay();
    await expect(member.correctDaily(queued.entities[key], patch, "2026-12-09")).rejects.toThrow("record_locked");
    expect((await member.state()).outbox.find(o=>o.id===op.id)).toEqual(op);
    // Replay the original operations in order, including the correction saved before 05:00.
    for (const [i, request] of queued.outbox.entries()) {
      const revision = i + 1;
      const entities = request.changes.map(({key,kind,id,day,data,deleted}) =>
        ({key,kind,id,day,data,deleted,version:revision}));
      await member.mutate(s => acknowledge(s, request, {status:"applied",entities,revision}));
    }
    const synced = await member.state();
    expect(synced.outbox.some(o=>o.id===op.id)).toBe(false);
    expect(synced.entities[key].data).toMatchObject(patch);
    expect(lockedCollectionId(synced, start)).toBe("whale");
  } finally {
    member.close();
  }
});

it("retains archived limits in last week's history without offering confirmation", async () => {
  const archived = crypto.randomUUID();
  const active = crypto.randomUUID();
  await make(archived, limit);
  await make(active, limit);
  await repo.weekly(add(archived), start);
  setDay(next);
  await repo.weekly({ type: "archive", habit: archived }, next);
  const book = await read();
  const prior = reviewRows([], book, next, [], start);
  expect(prior.weekly.find((w) => w.id === archived)?.week.count).toBe(1);
  expect(prior.pending).toEqual(new Set([active]));
  expect(reviewRows([], book, next, []).pending).toEqual(prior.pending);
  await repo.weekly({ type: "archive", habit: active }, next);
  const history = reviewRows([], await read(), next, [], start);
  expect(history.weekly).toHaveLength(2);
  expect(history.pending.size).toBe(0);
});

it("keeps an explicit limit zero separate from missing input, memo, credit and weekly confirmation", async () => {
  const habit = crypto.randomUUID();
  await make(habit, limit);
  const current = async () => (await read()).week(habit, start, start)!;
  const initial = await current();
  const cmd = {
    type: "edit", habit, day: start, rating: 0, count: 0, memo: "기록",
    revision: initial.days[0]!.revision,
  } as const;
  await repo.weekly(cmd, start);
  const memo = await current();
  expect(memo.days[0]?.explicitZero).toBe(false);
  const mark = { ...cmd, explicitZero: true, revision: memo.days[0]!.revision } as const;
  await repo.weekly(mark, start);
  const week = await current();
  expect(week.days[0]).toMatchObject({ count: 0, explicitZero: true, memo: "기록" });
  expect(week.proof).toBe(initial.proof);
  const restored = new WeeklyBook(parseRestorableState(await repo.exportBackup(),repo.scope));
  expect(restored.daily(habit,start)).toMatchObject({count:0,explicitZero:true,memo:"기록"});
  expect((await read()).week(habit, start, next)?.status).toBe("pending");
  await expect(repo.weekly(mark, start)).rejects.toThrow("weekly_stale");
  const inc = add(habit);
  await repo.weekly(inc, start);
  await repo.weekly({type:"undo",habit, day:start,target:inc.id},start);
  expect((await current()).days[0]?.explicitZero).toBe(false);
});

it("distinguishes unconfirmed, confirmed zero and observed limits in the same detail model", async () => {
  const id = crypto.randomUUID();
  await make(id, limit);
  const source = { book: await read(), today: next, item:{...settings(id),weekly:true},history:{} };
  expect(describeWeek(source,start)).toMatchObject({count:null,status:"확인 전"});
  expect(describeWeek({...source,today:"2026-12-15"},start)).toMatchObject({count:null,status:"미확인",cells:Array(7).fill("unknown")});
  setDay(next);
  await repo.weekly({ type:"confirm",week:start,selected:[{habit:id,proof:source.book.week(id,start,next)!.proof}] },next);
  expect(describeWeek({...source,book:await read()},start)).toMatchObject({count:0,status:"준수",cells:Array(7).fill(0)});
});
