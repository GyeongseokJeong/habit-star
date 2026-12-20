import { Star, ChevronLeft, ChevronRight } from "lucide-react";
import { dailyStarlight } from "@/lib/habits/daily-starlight";
import { isScheduled, type History } from "@/lib/habits/domain";
import type { CalendarChoice } from "@/lib/habits/calendar-summary";
import type { WeeklyBook } from "@/lib/habits/weekly";
import { weekStart } from "@/lib/habits/weekly-policy";
import { ruleUnit } from "@/lib/habits/weekly-labels";
import { addCalendarDays as shift } from "@/lib/habits/record-day";
import { resultLabel } from "./weekly-habits";

export function CalendarDay({
  history,
  day,
  today,
  filter,
  book,
  move,
  open,
}: {
  history: History;
  day: string;
  today: string;
  filter: CalendarChoice | null;
  book: WeeklyBook;
  move: (d: string) => void;
  open: (id: string) => void;
}) {
  const daily = history[day]?.filter(
    (h) =>
      (!filter || (filter.kind === "daily" && filter.id === h.id)) &&
      !book.daily(h.id, day),
  );
  const light = dailyStarlight(
    filter && !daily?.length ? undefined : daily,
    day,
  );
  const weekly = [...book.definitions.keys()].flatMap((id) => {
    const row = book.daily(id, day),
      d = book.definition(id, day);
    if (
      !row ||
      !d?.rule ||
      (filter && (id !== filter.id || filter.kind !== d.rule.mode))
    )
      return [];
    return [{ id, row, d, week: book.week(id, weekStart(day), today) }];
  });
  const prev = shift(day, -1),
    next = shift(day, 1);
  return (
    <div className="past-summary cal-day">
      <Star size={24} className="gold" />
      <div aria-live="polite">
        {light.state === "scheduled" ? (
          <h3>
            {light.completedCount}/{light.scheduledCount} 실천 · 하루 별빛{" "}
            {Number(light.percent.toFixed(1))}%
          </h3>
        ) : weekly.length ? (
          <h3>{filter?.title ?? "주간 습관"}</h3>
        ) : light.state === "rest" ? (
          <h3>예정된 습관 없음</h3>
        ) : (
          <h3>기록 없음</h3>
        )}
      </div>
      {daily?.map((h) => (
        <div className="past-row" key={h.id}>
          <div className="past-habit">
            <span className="habit-emoji" aria-hidden="true">
              {h.icon}
            </span>
            <div>
              <span>{h.title}</span>
              {h.memo && <p>{h.memo}</p>}
            </div>
          </div>
          <b>
            {!isScheduled(h, day) ? "쉬는 날" : h.completed ? "완료" : "미실천"}
          </b>
        </div>
      ))}
      {weekly.map(({ id, row, d, week }) => (
        <div className="cal-day-week" key={id}>
          <button className="wh-call" disabled={!week} onClick={() => open(id)}>
            <span>
              {d.settings.icon} {d.settings.title}
            </span>
            <strong>
              {d.rule?.mode === "limit" ? "기록" : "실천"} {row.count}회{" "}
              {week ? "›" : ""}
            </strong>
          </button>
          {row.memo && <p>{row.memo}</p>}
          {week && (
            <p>
              이 주의 {week.rule.mode === "goal" ? "목표" : "제한"} ·{" "}
              {week.count}/{week.rule.n}
              {ruleUnit(week.rule)} · {resultLabel(week.rule, week.status)}
            </p>
          )}
        </div>
      ))}
      <div className="cal-adjacent">
        <button
          disabled={!prev.startsWith(day.slice(0, 7))}
          onClick={() => move(prev)}
        >
          <ChevronLeft size={16} /> 이전 날
        </button>
        <button
          disabled={next > today || !next.startsWith(day.slice(0, 7))}
          onClick={() => move(next)}
        >
          다음 날 <ChevronRight size={16} />
        </button>
      </div>
    </div>
  );
}
