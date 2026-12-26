import { isScheduled, type Habit, type History } from "./domain";
import { addCalendarDays as shift } from "./record-day";
import { dailyCells, dates, reviewStatus, tally, type Item } from "./review";
import { ruleUnit } from "./weekly-labels";
import { weekStart } from "./weekly-policy";
import type { WeeklyBook } from "./weekly";

export type DetailWeek = {
  start: string;
  count: number | null;
  target: number;
  unit: string;
  label: string;
  message: string;
  status: string;
  kind: "daily" | "limit" | "goal";
  cells: (number | null | "unknown")[];
};
export type DetailSource = {
  item: Item;
  book: WeeklyBook;
  today: string;
  history: History;
  schedule?: Habit;
};
export function describeWeek(
  { item, book, today, history, schedule }: DetailSource,
  start: string,
): DetailWeek {
  const days = dates(start);
  const current = start === weekStart(today);
  const period = current
    ? "이번 주"
    : start === shift(weekStart(today), -7)
      ? "지난주"
      : "선택한 주";
  if (!item.weekly) {
    const cells = dailyCells(history, days, item.id, today);
    const { done, total } = tally(cells);
    // Completed days use their own historical plan. Only project future
    // scheduled dates, never future completions or pre-creation days.
    const target =
      total +
      days.filter((d) => d > today && schedule && isScheduled(schedule, d))
        .length;
    const now = cells[days.indexOf(today)];
    const message = !target
      ? "예정된 기록이 없어요"
      : !current
        ? done === target
          ? "모두 실천했어요"
          : done
            ? done + "일 실천했어요"
            : "실천 기록이 없어요"
        : now == null
          ? "오늘은 쉬는 날이에요"
          : done === target
            ? "예정된 날을 모두 채웠어요"
            : done === target - 1 && !now
              ? "하루만 더 실천하면 돼요"
              : now
                ? "오늘 실천 완료"
                : "오늘의 실천이 남았어요";
    return {
      start,
      kind: "daily",
      count: target ? done : null,
      target,
      unit: "일",
      label: period + " 실천한 날",
      message,
      status: !target
        ? "일정 없음"
        : done === target
          ? "모두 실천"
          : current
            ? "진행 중"
            : "미달성",
      cells,
    };
  }
  const week = book.week(item.id, start, today);
  if (!week)
    return {
      start,
      kind: "goal",
      count: null,
      target: 0,
      unit: "회",
      label: period + " 기록",
      message: "예정된 기록이 없어요",
      status: "일정 없음",
      cells: days.map(() => null),
    };
  const { count, rule } = week;
  const status = reviewStatus(book, week, today);
  const unit = ruleUnit(rule);
  const base = { start, target: rule.n, unit, kind: rule.mode };
  const exempt =
    status === "exempt" ||
    (week.partial && current && status !== "achieved" && status !== "over");
  if (rule.mode === "goal") {
    const extra = count - rule.n;
    return {
      ...base,
      count,
      label: period + " 실천",
      message:
        extra > 0
          ? "목표보다 " + extra + "회 더 했어요"
          : extra === 0
            ? "목표를 달성했어요"
            : exempt
              ? "첫 주는 기록만 남겨요"
              : !current
                ? count
                  ? count + "회 실천했어요"
                  : "실천 기록이 없어요"
                : !count
                  ? "첫 실천을 시작해요"
                  : -extra + "회 남았어요",
      status:
        extra > 0
          ? "초과 달성"
          : extra === 0
            ? "달성"
            : exempt
              ? "적응 주"
              : current
                ? "진행 중"
                : "미달성",
      cells: week.days.map((d) => (d && d.day <= today ? d.count : null)),
    };
  }
  const cells = week.days.map((d) =>
    !d || d.day > today
      ? null
      : d.count || d.explicitZero || status === "confirmed"
        ? d.count
        : ("unknown" as const),
  );
  // One recorded zero is not proof of the other six days. Only a whole-week
  // confirmation can resolve an expired/pending zero total.
  const missing =
    !count &&
    (status === "pending" ||
      status === "unconfirmed" ||
      cells.includes("unknown") ||
      !cells.includes(0));
  const state =
    status === "over"
      ? "초과"
      : exempt
        ? "적응 주"
        : status === "confirmed"
          ? "준수"
          : status === "pending"
            ? "확인 전"
            : status === "unconfirmed"
              ? "미확인"
              : missing
                ? "미입력"
                : count === rule.n && count > 0
                  ? "한도 도달"
                  : "한도 이내";
  return {
    ...base,
    cells,
    count: missing ? null : count,
    label: period + " 발생 기록",
    status: state,
    message:
      status === "over"
        ? "한도를 " + (count - rule.n) + unit + " 초과했어요"
        : exempt
          ? "첫 주는 기록만 남겨요"
          : status === "confirmed"
            ? "한도를 지켰어요"
            : status === "pending"
              ? "기록 확인이 필요해요"
              : status === "unconfirmed"
                ? "기록 미확인"
                : state === "한도 도달"
                  ? "한도에 도달했어요"
                  : cells[days.indexOf(today)] === "unknown" && !count
                    ? "오늘 기록 미확인"
                    : "현재 한도 이내예요",
  };
}
