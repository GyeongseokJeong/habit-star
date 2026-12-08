import { validDay, type Habit, type History } from "./domain";

export type HabitTimelineRecord = Pick<Habit, "completed" | "rating" | "memo"> & { day: string };
export type HabitTimeline = Pick<Habit, "id" | "title" | "icon"> & {
  isCurrent: boolean;
  records: HabitTimelineRecord[];
};

/** Build a read-only index of confirmed observations, not scheduled days.
 * The caller supplies actual (demo-filtered) committed history. Archived
 * snapshots retain their identity even when a current habit disappears. */
export function buildHabitTimelines(history: History, currentHabits: Habit[], today: string): HabitTimeline[] {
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
  return [...timelines.values()].sort((a, b) =>
    Number(b.isCurrent) - Number(a.isCurrent) ||
    a.title.localeCompare(b.title, "ko-KR") ||
    b.records[0].day.localeCompare(a.records[0].day) ||
    a.id.localeCompare(b.id));
}
