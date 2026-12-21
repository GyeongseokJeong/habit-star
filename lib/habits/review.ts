import { isScheduled, type History, type Habit } from "./domain";
import { dailyStarlight } from "./daily-starlight";
import { addCalendarDays as shift } from "./record-day";
import { recentWeeks } from "./week-trend";
import type { WeeklyBook, Week } from "./weekly";

export type Item = { id: string; title: string; icon: string; weekly: boolean };
export const dates = (start: string) =>
  Array.from({ length: 7 }, (_, i) => shift(start, i));
export const pct = (done: number, total: number) =>
  total ? Math.round((done * 100) / total) + "%" : "—";
export function dailyRange(history: History, today: string) {
  const columns = dates(shift(today, -7)).map((day) => ({
    day,
    ...dailyStarlight(history[day], day),
  }));
  return {
    columns,
    completedCount: columns.reduce((n, v) => n + v.completedCount, 0),
    scheduledCount: columns.reduce((n, v) => n + v.scheduledCount, 0),
  };
}
export function dailyCells(history: History, days: string[], id: string) {
  return days.map((day) => {
    const row = history[day]?.find((h) => h.id === id);
    return row && isScheduled(row, day) ? Number(row.completed) : null;
  });
}
export function tally(cells: (number | null)[]) {
  const total = cells.filter((n) => n !== null).length;
  const done = cells.filter(Boolean).length;
  return { total, done, label: pct(done, total) };
}
export function prioritize<T extends { id: string }>(
  rows: T[],
  pins: string[],
  pending = new Set<string>(),
) {
  const order = new Map(pins.map((id, i) => [id, i]));
  const rank = (id: string) =>
    order.get(id) ?? pins.length + Number(!pending.has(id));
  return [...rows].sort((a, b) => rank(a.id) - rank(b.id));
}
export function weeklyPreview<T extends { id: string }>(
  sorted: T[],
  pending: Set<string>,
) {
  let used = false;
  return sorted
    .filter((row) => {
      if (!pending.has(row.id)) return true;
      if (used) return false;
      used = true;
      return true;
    })
    .slice(0, 2);
}
export function reviewRows(
  habits: Habit[],
  book: WeeklyBook,
  today: string,
  pins: string[],
) {
  const past = recentWeeks(book, today);
  const weekly = book.weeks(shift(past[3].start, 7), today);
  const active = new Set(weekly.map((w) => w.habit));
  const pending = new Set(
    past[3].rows
      .filter((w) => w.status === "pending" && active.has(w.habit))
      .map((w) => w.habit),
  );
  const series = new Map<string, (Week | undefined)[]>();
  for (const w of weekly)
    series.set(
      w.habit,
      past.map((col) => col.rows.find((x) => x.habit === w.habit)),
    );
  return {
    past,
    series,
    pending,
    daily: prioritize(
      habits.map((h) => ({ ...h, weekly: false })),
      pins,
    ),
    weekly: prioritize(
      weekly.map((w) => ({ ...w.settings, weekly: true, rule: w.rule })),
      pins,
      pending,
    ),
  };
}
