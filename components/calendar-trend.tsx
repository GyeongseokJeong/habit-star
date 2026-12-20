import { addCalendarDays as shift } from "@/lib/habits/record-day";
import type { History } from "@/lib/habits/domain";
import { dailyStarlight } from "@/lib/habits/daily-starlight";
import { rate } from "@/lib/habits/calendar-summary";
import type { WeeklyBook } from "@/lib/habits/weekly";

export function CalendarTrend({
  history,
  book,
  start,
}: {
  history: History;
  book: WeeklyBook;
  start: string;
}) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = shift(start, i);
    const records = history[day]?.filter((h) => !book.daily(h.id, day));
    return { day, ...dailyStarlight(records, day) };
  });
  const planned = days.reduce((n, d) => n + d.scheduledCount, 0);
  const done = days.reduce((n, d) => n + d.completedCount, 0);
  const percent = rate(done, planned);
  return (
    <section
      className="cal-trend panel"
      aria-label="최근 일주일 일일 습관 달성률"
    >
      <h2>
        일일 습관 달성률　<b>{percent === null ? "—" : percent + "%"}</b>
      </h2>
      <p>
        {planned
          ? "예정 " + planned + "회 중 " + done + "회 실천"
          : "예정된 일일 습관 기록이 없어요."}
      </p>
      <div>
        {days.map((d) => {
          const label =
            d.state === "rest"
              ? "휴식"
              : d.state === "unrecorded"
                ? "미기록"
                : d.completedCount + "/" + d.scheduledCount;
          const weekday = "일월화수목금토"[
            new Date(d.day + "T12:00Z").getUTCDay()
          ];
          return (
            <div
              key={d.day}
              role="img"
              aria-label={d.day + " " + weekday + "요일 " + label}
            >
              <span>{label}</span>
              <div>
                <i style={{ height: d.percent + "%" }} />
              </div>
              <span>
                {Number(d.day.slice(-2))}일 {weekday}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
