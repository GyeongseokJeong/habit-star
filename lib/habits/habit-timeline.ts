import type { WeeklyBook } from "./weekly";
import { ruleUnit } from "./weekly-labels";
import { weekStart } from "./weekly-policy";
import { validDay, type Habit, type History } from "./domain";

export type HabitTimelineRecord = Pick<Habit, "completed" | "rating" | "memo"> & { day: string; weekly?: string };
export type HabitTimeline = Pick<Habit, "id" | "title" | "icon"> & {
  isCurrent: boolean;
  records: HabitTimelineRecord[];
};

/** Build a read-only index of confirmed observations, not scheduled days.
 * The caller supplies actual (demo-filtered) committed history. Archived
 * snapshots retain their identity even when a current habit disappears. */
export function buildHabitTimelines(history: History, currentHabits: Habit[], today: string, book?: WeeklyBook): HabitTimeline[] {
  if (!validDay(today)) return [];
  const current = new Map(currentHabits.map(habit => [habit.id, habit]));
  const timelines = new Map<string, HabitTimeline>();
  const days = Object.keys(history).filter(day => validDay(day) && day <= today).sort().reverse();
  for (const day of days) {
    for (const habit of history[day]) {
      if (!habit.completed && habit.rating <= 0 && !habit.memo.trim()) continue;
      let timeline = timelines.get(habit.id);
      if (!timeline) {
        const label = current.get(habit.id) ?? habit;
        timeline = { id: habit.id, title: label.title, icon: label.icon, isCurrent: current.has(habit.id), records: [] };
        timelines.set(habit.id, timeline);
      }
      if (timeline.records.at(-1)?.day === day) continue;
      timeline.records.push({ day, completed: habit.completed, rating: habit.rating, memo: habit.memo });
    }
  }
  if (book) for (const habit of book.definitions.keys()) {
    const latest = book.definition(habit, today);
    if (!latest) continue;
    const { id, title, icon } = latest.settings;
    const timeline: HabitTimeline = timelines.get(id) ?? { id, title, icon, isCurrent:false, records:[] };
    timeline.isCurrent ||= !!latest.rule && !latest.archived;
    for (const day of new Set([...book.days, ...book.confirmationDays])) {
      if (day>today) continue;
      const row = book.daily(habit,day);
      if (!row) continue;
      const week = book.confirmationDays.has(day) && book.week(habit,weekStart(day),today);
      const confirmed = week && week.eligible ? " · 주 "+week.count+ruleUnit(week.rule)+" 확인 완료" : "";
      if (!row.count && !row.memo.trim() && !confirmed) continue;
      timeline.records.push({day, completed:false, rating:row.rating, memo:row.memo,
        weekly:row.count+"회 기록"+confirmed});
    }
    if (timeline.records.length) {
      timeline.records.sort((a,b)=>b.day.localeCompare(a.day));
      timelines.set(id,timeline);
    }
  }
  return [...timelines.values()].sort((a, b) =>
    Number(b.isCurrent) - Number(a.isCurrent) ||
    a.title.localeCompare(b.title, "ko-KR") ||
    b.records[0].day.localeCompare(a.records[0].day) ||
    a.id.localeCompare(b.id));
}
