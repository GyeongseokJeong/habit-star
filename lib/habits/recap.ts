import { calendarSummary, type CalendarSummary } from "./calendar-summary";
import type { History } from "./domain";
import type { WeeklyBook } from "./weekly";
import { addCalendarDays } from "./record-day";

// today is the repository record day, including its time zone and 05:00 boundary.
export function closedPeriod(period: string, today: string) {
  return (
    /^\d{4}(-(0[1-9]|1[0-2]))?$/.test(period) &&
    period < addCalendarDays(today, -1).slice(0, period.length)
  );
}
export function previousMonth(month: string) {
  return addCalendarDays(month.slice(0, 7) + "-01", -1).slice(0, 7);
}
export function monthHighlight(stats: CalendarSummary) {
  return stats.list
    .filter((r) => r.kind !== "limit" && r.days.size > 0)
    .sort(
      (a, b) =>
        b.days.size - a.days.size ||
        b.count - a.count ||
        a.id.localeCompare(b.id),
    )[0];
}
export function annualSummary(
  history: History,
  book: WeeklyBook,
  year: string,
  today: string,
) {
  if (year.length !== 4 || !closedPeriod(year, today)) return null;
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = year + "-" + String(i + 1).padStart(2, "0");
    return { month, stats: calendarSummary(history, book, month, today) };
  });
  let days = 0,
    total = 0,
    peak = 0;
  const runs = new Map<string, { last: string; length: number }>();
  let longest: { length: number; title: string; icon: string } | undefined;
  for (const { stats } of months) {
    days += stats.days;
    total += stats.total;
    peak = Math.max(peak, stats.days);
    for (const row of stats.ordinary) {
      for (const day of row.days) {
        const prior = runs.get(row.id);
        const length =
          prior && addCalendarDays(prior.last, 1) === day
            ? prior.length + 1
            : 1;
        runs.set(row.id, { last: day, length });
        if (!longest || length > longest.length)
          longest = { length, title: row.title, icon: row.icon };
      }
    }
  }
  return { days, total, months, peak, longest };
}
