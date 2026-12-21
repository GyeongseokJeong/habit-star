import { isScheduled, type History, type Habit } from "./domain";
import { dailyStarlight } from "./daily-starlight";
import { addCalendarDays as shift } from "./record-day";
import { weekStart } from "./weekly-policy";
import { recentWeeks } from "./week-trend";
import type { WeeklyBook, Week } from "./weekly";

export type Item = { id: string; title: string; icon: string; weekly: boolean };
export const dates = (start: string) =>
  Array.from({ length: 7 }, (_, i) => shift(start, i));
export const pct = (done: number, total: number) =>
  total ? Math.round((done * 100) / total) + "%" : "—";
export function dailyRange(
  history: History,
  today: string,
  start = weekStart(today),
  ids?: Set<string>,
) {
  const columns = dates(start).map((day) => ({
    day,
    future: day > today,
    ...dailyStarlight(
      day > today
        ? undefined
        : ids
          ? history[day]?.filter((h) => ids.has(h.id))
          : history[day],
      day,
    ),
  }));
  return {
    columns,
    completedCount: columns.reduce((n, v) => n + v.completedCount, 0),
    scheduledCount: columns.reduce((n, v) => n + v.scheduledCount, 0),
  };
}
export function dailyCells(
  history: History,
  days: string[],
  id: string,
  today = "9999-12-31",
) {
  return days.map((day) => {
    if (day > today) return null;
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
// Archiving after a week ends keeps its history, but closes confirmation.
export function reviewStatus(
  book: WeeklyBook,
  week: Week,
  today: string,
): Week["status"] {
  return week.status === "pending" &&
    book.definition(week.habit, today)?.archived
    ? "unconfirmed"
    : week.status;
}

export function reviewRows(
  habits: Habit[],
  book: WeeklyBook,
  today: string,
  pins: string[],
  start = weekStart(today),
) {
  const past = recentWeeks(book, today);
  const weekly = book.weeks(start, today);

  const pending = new Set(
    past[3].rows
      .filter((w) => reviewStatus(book, w, today) === "pending")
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
      weekly.map((w) => ({
        ...w.settings,
        weekly: true,
        rule: w.rule,
        week: w,
      })),
      pins,
      start === past[3].start ? pending : new Set<string>(),
    ),
  };
}
