import { type CalendarChoice, monthWeeks } from "@/lib/habits/calendar-summary";
import type { WeeklyBook } from "@/lib/habits/weekly";
import { ruleUnit } from "@/lib/habits/weekly-labels";
import { addCalendarDays as shift } from "@/lib/habits/record-day";
import { dateLabel, resultLabel } from "./weekly-habits";

export function CalendarWeeks({
  book,
  month,
  filter,
  today,
  onDate,
}: {
  book: WeeklyBook;
  month: string;
  filter: CalendarChoice;
  today: string;
  onDate: (date: string) => void;
}) {
  const starts = monthWeeks(month);
  return (
    <div
      className="cal-weeks"
      role="group"
      aria-label="월요일부터 일요일까지 주별 결과"
      style={{
        gridTemplateColumns: "repeat(" + starts.length + ",minmax(0,1fr))",
      }}
    >
      {starts.map((start, i) => {
        const w = book.week(filter.id, start, today);
        const observed = w?.days.filter(
          (d) => d?.day.startsWith(month) && d.day <= today,
        );
        const day =
          observed?.find((d) => d?.count)?.day ?? observed?.at(-1)?.day;
        const range = dateLabel(start) + " ~ " + dateLabel(shift(start, 6));
        const label =
          w && day && w.rule.mode === filter.kind
            ? resultLabel(w.rule, w.status)
            : null;
        return (
          <button
            key={start}
            title={range}
            aria-label={
              range +
              " " +
              (w && label
                ? label + " " + w.count + "/" + w.rule.n + ruleUnit(w.rule)
                : "해당 없음")
            }
            disabled={!label}
            onClick={() => day && onDate(day)}
          >
            <small>{i + 1}주</small>
            {label && w ? (
              <>
                <strong>
                  {w.count}/{w.rule.n}
                  {ruleUnit(w.rule)}
                </strong>
                <span
                  className={
                    w.status === "achieved" || w.status === "confirmed"
                      ? "gold"
                      : ""
                  }
                >
                  {label
                    .replace("목표 ", "")
                    .replace("한도 ", "")
                    .replace("확인 완료", "확인")}
                </span>
              </>
            ) : (
              "—"
            )}
          </button>
        );
      })}
    </div>
  );
}
