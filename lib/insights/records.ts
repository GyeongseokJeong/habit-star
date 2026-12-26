import { isScheduled, type Habit, type History } from "../habits/domain";
import { weekStart, type Rule } from "../habits/weekly-policy";
import { addCalendarDays as shift } from "../habits/record-day";
import type { WeeklyBook } from "../habits/weekly";
import type { Series, Point } from "./engine";

export interface Period {
  start: string;
  total: number;
  status: string;
  first: number;
  hit: number;
  over: number;
  middle: number;
  rule: Rule;
  valid: boolean;
}
export interface RecordSeries extends Series {
  title: string;
  icon: string;
  rule?: Rule;
  periods: Period[];
  counts: (number | null)[];
  notes: string[];
}
export interface WindowData {
  days: string[];
  rows: RecordSeries[];
}
const signature = (rule?: Rule | null) =>
  rule ? [rule.mode, rule.once, rule.n].join("/") : "daily";
function threshold(counts: (number | null)[], n: number) {
  if (n <= 0) return -1;
  let total = 0;
  for (let i = 0; i < counts.length; i++) {
    const value = counts[i];
    if (value == null) continue; // Accumulate known events without imputing a zero.
    total += value;
    if (total >= n) return i;
  }
  return -1;
}
// history is the app's actualPracticeHistory projection, excluding seed examples.
export function project(
  history: History,
  habits: Habit[],
  book: WeeklyBook,
  today: string,
  span: 12 | 24 = 12,
  previous = 0,
): WindowData {
  const end = shift(weekStart(today), -previous * 7);
  const days = Array.from({ length: span * 7 }, (_, i) =>
    shift(end, i - span * 7),
  );
  const weekly = book.complete ? book.weeks(weekStart(today), today) : [];
  const ids = new Set(weekly.map((w) => w.habit));
  const entries = days.map(
    (day) => new Map((history[day] ?? []).map((h) => [h.id, h])),
  );
  const active = days.map((day, i) =>
    Array.from(entries[i].values()).some(
      (h) => isScheduled(h, day) && h.completed,
    ),
  );
  const rows: RecordSeries[] = [];
  function empty(
    h: Pick<Habit, "id" | "title" | "icon">,
    rule?: Rule,
  ): RecordSeries {
    const row = {
      id: h.id,
      title: h.title,
      icon: h.icon,
      rule,
      periods: [],
      values: days.map(() => null),
      counts: days.map(() => null),
      notes: days.map(() => "기록 없음"),
      inferred: days.map(() => false),
      changed: false,
    };
    rows.push(row);
    return row;
  }
  for (const w of weekly) {
    const row = empty(w.settings, w.rule);
    for (let start = 0; start < days.length; start += 7) {
      const week = book.week(w.habit, days[start], today);
      if (!week) continue;
      const same = signature(week.rule) === signature(w.rule);
      if (!same) row.changed = true;
      const goal = week.rule.mode === "goal";
      const valid =
        same &&
        ["confirmed", "achieved", "missed", "over"].includes(week.status);
      const counts = week.days.map((r) =>
        r && (goal || r.count || r.explicitZero || week.status === "confirmed")
          ? r.count
          : null,
      );
      const hit = threshold(counts, week.rule.n);
      const over = threshold(counts, week.rule.n + 1);
      row.periods.push({
        start: week.start,
        total: week.count,
        status: week.status,
        valid,
        first: counts.findIndex((x) => !!x),
        hit,
        over,
        rule: week.rule,
        middle: counts.slice(0, 3).reduce<number>((n, x) => n + (x ?? 0), 0),
      });
      week.days.forEach((r, j) => {
        const i = start + j;
        if (!r) return;
        if (r.count || r.explicitZero) active[i] = true;
        row.counts[i] = counts[j];
        const reason = !same
          ? "이전 목표"
          : week.status === "exempt"
            ? "적응 주"
            : goal && hit >= 0 && j > hit && !r.count
              ? "목표 달성 후"
              : r.memo &&
                  !r.count &&
                  !r.explicitZero &&
                  week.status !== "confirmed"
                ? "메모만 기록"
                : counts[j] === null
                  ? "미확인"
                  : "";
        if (!reason) {
          row.values[i] = r.count ? 1 : 0;
          if (goal && !r.count) row.inferred![i] = true;
        }
        row.notes[i] =
          reason ||
          (r.count
            ? r.count + "회"
            : r.explicitZero
              ? "0회 확인"
              : goal
                ? "실천 기록 없음"
                : "주간 확인");
      });
    }
  }
  for (const h of habits) {
    if (ids.has(h.id)) continue;
    const row = empty(h);
    days.forEach((day, i) => {
      const r = entries[i].get(h.id);
      if (!r) return;
      if (!isScheduled(r, day)) {
        row.notes[i] = "예정 없음";
        return;
      }
      if (!r.completed && r.memo) {
        row.notes[i] = "메모만 기록";
        return;
      }
      row.values[i] = r.completed ? 1 : 0;
      row.inferred![i] = !r.completed;
      row.notes[i] = r.completed ? "완료" : "완료 기록 없음";
      row.counts[i] = row.values[i];
    });
  }
  for (const row of rows)
    days.forEach((_, i) => {
      if (row.inferred?.[i] && !active[i]) {
        row.values[i] = null;
        row.counts[i] = null;
        row.notes[i] = "관찰 근거 부족";
      }
    });
  return { days, rows };
}
export const statuses: Record<string, string> = {
  achieved: "달성",
  missed: "미달성",
  confirmed: "준수",
  over: "초과",
  exempt: "적응 주",
  unconfirmed: "미확인",
  pending: "확인 대기",
};
export const validWeeks = (h: RecordSeries) => h.periods.filter((w) => w.valid);
export const won = (p: Period) =>
  p.status === "achieved" || p.status === "confirmed";
export function recovery(h: RecordSeries) {
  const list = h.values
    .map((v, i) => ({ v, i }))
    .filter(({ i }) => h.notes[i] !== "예정 없음");
  const cases: { start: number; fast: boolean; elapsed: number | null }[] = [];
  for (let j = 1; j + 1 < list.length; j++) {
    if (list[j - 1].v !== 1 || list[j].v !== 0 || list[j + 1].v == null)
      continue;
    let k = j + 1;
    while (list[k]?.v === 0) k++;
    cases.push({
      start: list[j].i,
      fast: list[j + 1].v === 1,
      elapsed: list[k]?.v === 1 ? list[k].i - list[j].i : null,
    });
  }
  return cases;
}
export function weekdays(h: RecordSeries) {
  return Array.from({ length: 7 }, (_, d) => {
    const observed = h.values.filter((x, i) => i % 7 === d && x != null);
    return { total: observed.length, done: observed.filter(Boolean).length };
  });
}
export function available(h: RecordSeries) {
  if (h.rule)
    return (
      validWeeks(h).filter((w) => h.rule?.mode === "limit" || w.first >= 0)
        .length >= 6
    );
  return weekdays(h).some((x) => x.total >= 4) || recovery(h).length >= 5;
}
export function actualRate(xs: Point[]) {
  const n = xs.filter((x) => x != null).length;
  return n ? xs.filter(Boolean).length / n : null;
}
