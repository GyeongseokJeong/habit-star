import { isScheduled, type History } from "./domain";
import { addCalendarDays as shift } from "./record-day";
import { weekStart } from "./weekly-policy";
import type { WeeklyBook } from "./weekly";

export type CalendarKind = "daily" | "goal" | "limit";
export type CalendarChoice = {
  id: string;
  title: string;
  icon: string;
  kind: CalendarKind;
};
export type CalendarRow = CalendarChoice & {
  count: number;
  planned: number;
  days: Set<string>;
};
export const choiceKey = (item: CalendarChoice) => item.kind + ":" + item.id;
export const rate = (count: number, total: number) =>
  total ? Math.round((count * 100) / total) : null;

/** Input already excludes unconfirmed examples. Only actual days contribute to the
 * month. Weekly evaluations use full Monday–Sunday windows, even across months. */
export function calendarSummary(
  history: History,
  book: WeeklyBook,
  month: string,
  today: string,
) {
  const rows = new Map<string, CalendarRow>();
  const active = new Set<string>(),
    goalDays = new Set<string>();
  const first = month + "-01";
  const starts = new Set<string>();
  let planned = 0,
    daily = 0,
    goals = 0;
  function add(
    item: CalendarChoice,
    day: string,
    count: number,
    scheduled: boolean,
  ) {
    const key = choiceKey(item);
    const row = rows.get(key) ?? {
      ...item,
      count: 0,
      planned: 0,
      days: new Set<string>(),
    };
    rows.set(key, row);
    row.title = item.title;
    row.icon = item.icon;
    if (scheduled) row.planned++;
    if (!count) return;
    row.count += count;
    row.days.add(day);
    if (item.kind === "limit") return;
    active.add(day);
    if (item.kind === "goal") {
      goalDays.add(day);
      goals += count;
    } else daily += count;
  }
  for (
    let day = first;
    day.startsWith(month) && day <= today;
    day = shift(day, 1)
  ) {
    starts.add(weekStart(day));
    for (const h of history[day] ?? []) {
      if (book.daily(h.id, day) || !isScheduled(h, day)) continue;
      planned++;
      add(
        { id: h.id, title: h.title, icon: h.icon, kind: "daily" },
        day,
        Number(h.completed),
        true,
      );
    }
    for (const id of book.definitions.keys()) {
      const result = book.daily(id, day);
      const def = book.definition(id, day);
      if (!result || !def?.rule) continue;
      const { title, icon } = def.settings;
      add({ id, title, icon, kind: def.rule.mode }, day, result.count, false);
    }
  }
  const list = [...rows.values()];
  const ordinary = list
    .filter((r) => r.kind === "daily")
    .sort(
      (a, b) =>
        b.count * a.planned - a.count * b.planned ||
        b.count - a.count ||
        a.title.localeCompare(b.title, "ko") ||
        a.id.localeCompare(b.id),
    );
  return {
    rows,
    list,
    ordinary,
    starts: [...starts],
    goalDays,
    planned,
    daily,
    goals,
    total: daily + goals,
    days: active.size,
    percent: rate(daily, planned),
  };
}
export type CalendarSummary = ReturnType<typeof calendarSummary>;

// Include every visible row, even before the first record and after today.
export function monthWeeks(month: string) {
  const result: string[] = [];
  for (
    let start = weekStart(month + "-01");
    start.slice(0, 7) <= month;
    start = shift(start, 7)
  )
    result.push(start);
  return result;
}
