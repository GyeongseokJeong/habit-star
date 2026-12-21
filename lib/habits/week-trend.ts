import { addCalendarDays as shift } from "./record-day";
import type { Week, WeeklyBook } from "./weekly";
import { weekStart } from "./weekly-policy";

export function summarizeGoals(rows: Pick<Week, "rule" | "status">[]) {
  const goals = rows.filter(
    (w) => w.rule.mode === "goal" && w.status !== "exempt",
  );
  const count = goals.filter((w) => w.status === "achieved").length;
  return {
    count,
    total: goals.length,
    percent: goals.length ? Math.round((count * 100) / goals.length) : null,
  };
}
export function recentWeeks(book: WeeklyBook, today: string) {
  return [4, 3, 2, 1].map((i) => {
    const start = shift(weekStart(today), -7 * i);
    const rows = book.weeks(start, today);
    return { start, rows, ...summarizeGoals(rows) };
  });
}
export function streak(
  book: Pick<WeeklyBook, "week">,
  row: Week,
  today: string,
) {
  let n = 0;
  let cur: Week | undefined = row;
  while (cur && (cur.status === "achieved" || cur.eligible)) {
    n++;
    cur = book.week(row.habit, shift(cur.start, -7), today);
    if (cur?.rule.mode !== row.rule.mode) break;
  }
  return n;
}
export function insight(
  book: WeeklyBook,
  period: ReturnType<typeof recentWeeks>[number],
  today: string,
  runs: Map<string, number>,
) {
  const { rows, count, total, start } = period;
  if (total && count === total) return `목표 ${total}개를 모두 달성했어요.`;
  const goals = rows.filter((w) => w.rule.mode === "goal");
  const best = goals.reduce<Week | undefined>(
    (a, w) =>
      !a || (runs.get(w.habit) ?? 0) > (runs.get(a.habit) ?? 0) ? w : a,
    undefined,
  );
  if (best && (runs.get(best.habit) ?? 0) > 1)
    return `${best.settings.title} 목표를 ${runs.get(best.habit)}주 연속 달성했어요.`;
  let restart = "";
  for (const w of goals) {
    const prev = book.week(w.habit, shift(start, -7), today);
    if (
      !prev ||
      prev.partial ||
      w.partial ||
      prev.rule.mode !== "goal" ||
      prev.rule.once !== w.rule.once ||
      prev.count >= w.count
    )
      continue;
    if (prev.count)
      return `${w.settings.title} 실천이 전주보다 ${w.count - prev.count}회 늘었어요.`;
    if (book.week(w.habit, shift(start, -14), today)?.count)
      restart = w.settings.title + " 습관을 다시 시작했어요.";
  }
  return (
    restart ||
    (goals.some((w) => w.count)
      ? "작은 실천도 소중한 기록이에요."
      : total
        ? "다시 시작할 때도 내 속도로 가요."
        : "")
  );
}
export function weekRange(start: string, today: string) {
  const end = shift(start, 6);
  const label = (d: string) =>
    d.slice(d.slice(0, 4) === today.slice(0, 4) ? 5 : 0).replaceAll("-", ".");
  return label(start) + " – " + label(end);
}
