import { CalendarShare, type CalendarExport } from "./calendar-share";
import { useMemo } from "react";
import { ChevronRight, Sparkles } from "lucide-react";
import { calendarGrowth } from "@/lib/constellation/calendar-growth";
import type { ConstellationGrowth } from "@/lib/constellation/growth";
import type { State } from "@/lib/habits/repository";
import type { WeeklyBook } from "@/lib/habits/weekly";
import { addCalendarDays as shift } from "@/lib/habits/record-day";
import {
  rate,
  type CalendarSummary,
  type CalendarChoice,
} from "@/lib/habits/calendar-summary";

export type RecapSource = CalendarExport & {
  state: State;
  growth: ConstellationGrowth;
};
export function CalendarRecap({
  source,
  month,
  today,
  stats,
  book,
  timelineIds,
  onHabitTimeline,
  onTimelinePicker,
  onFilter,
}: {
  source: RecapSource;
  month: string;
  today: string;
  stats: CalendarSummary;
  book: WeeklyBook;
  timelineIds: ReadonlySet<string>;
  onHabitTimeline: (id: string) => void;
  onTimelinePicker: () => void;
  onFilter: (c: CalendarChoice) => void;
}) {
  const { state, growth } = source;
  const { points, items } = useMemo(
    () => calendarGrowth(state, growth, month, today),
    [state, growth, month, today],
  );
  const name = Number(month.slice(-2)) + "월";
  const hero = items[0];
  return (
    <>
      {hero && (
        <div
          className="cal-art"
          style={{
            backgroundImage:
              'linear-gradient(90deg,rgba(8,11,31,.96),rgba(8,11,31,.68) 45%,transparent 90%),url("' +
              hero.art.homeSrc +
              '")',
          }}
        >
          <span>✦ {name}에 모은 별빛</span>
          <b>+{points}점</b>
          <span>
            {hero.label}　
            {hero.before !== hero.art.stage ? hero.before + "단계 → " : ""}
            {hero.art.stage}단계
          </span>
          <small>
            {hero.remaining
              ? "다음 단계까지 " + hero.remaining + "점"
              : "마지막 단계"}
            {items.length > 1 ? " · 이번 달 +" + hero.points + "점" : ""}
          </small>
        </div>
      )}
      {items.slice(1).map((item) => (
        <p className="cal-extra" key={item.id}>
          {item.label} +{item.points}점 ·{" "}
          {item.before !== item.art.stage ? item.before + "단계 → " : ""}
          {item.art.stage}단계
        </p>
      ))}
      <section
        className="monthly-footprint"
        aria-labelledby="monthly-footprint-heading"
      >
        <div className="monthly-footprint-header">
          <h4 id="monthly-footprint-heading">
            <Sparkles size={16} aria-hidden="true" /> {name}의 발자취
          </h4>
          <span>
            총 <strong>{stats.total}회</strong> 실천
          </span>
        </div>
        {stats.total === 0 && (
          <p className="monthly-footprint-empty">아직 실천 기록이 없어요.</p>
        )}
        {stats.ordinary.length > 0 && (
          <>
            <p className="cal-extra">일일 습관 {stats.daily}회 · 달성률순</p>
            <ul className="monthly-footprint-list">
              {stats.ordinary.map((h) => {
                const percent = rate(h.count, h.planned) ?? 0;
                const content = (
                  <>
                    <span
                      className="monthly-footprint-emoji"
                      aria-hidden="true"
                    >
                      {h.icon}
                    </span>
                    <span className="monthly-footprint-name">
                      {h.title}
                      <span className="cal-meter" aria-hidden="true">
                        <i style={{ width: percent + "%" }} />
                      </span>
                    </span>
                    <span className="monthly-footprint-count">
                      {h.count}/{h.planned}회 <b>{percent}%</b>
                    </span>
                  </>
                );
                return (
                  <li key={h.id}>
                    {timelineIds.has(h.id) ? (
                      <button
                        type="button"
                        id={"monthly-footprint-habit-" + h.id}
                        className="monthly-footprint-row"
                        aria-label={
                          h.title + " " + h.count + "회, 습관별 기록 보기"
                        }
                        aria-description={
                          "예정 " + h.planned + "회 중 " + percent + "%"
                        }
                        onClick={() => onHabitTimeline(h.id)}
                      >
                        {content}
                        <ChevronRight size={15} aria-hidden="true" />
                      </button>
                    ) : (
                      <div className="monthly-footprint-row">{content}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
        {(["goal", "limit"] as const).map((kind) => {
          const rows = stats.list.filter((h) => h.kind === kind);
          if (!rows.length) return null;
          return (
            <section key={kind} className="cal-week-recap">
              <h4>
                {kind === "goal"
                  ? "주간 목표 " + stats.goals + "회"
                  : "주간 제한 · 실천 합계 제외"}
              </h4>
              {rows.map((h) => {
                const prior = stats.starts
                  .filter(
                    (s) => shift(s, 6) < today && shift(s, 6).startsWith(month),
                  )
                  .map((s) => book.week(h.id, s, today))
                  .filter(
                    (w) => w?.rule.mode === kind && w.status !== "exempt",
                  );
                const done = prior.filter(
                  (w) => w?.eligible || w?.status === "achieved",
                ).length;
                return (
                  <button key={h.id} onClick={() => onFilter(h)}>
                    <span>
                      {h.icon} {h.title}
                    </span>
                    <small>
                      {h.count}회 ·{" "}
                      {prior.length
                        ? done +
                          "/" +
                          prior.length +
                          "주 " +
                          (kind === "goal" ? "달성" : "준수 확인")
                        : "종료 주 없음"}{" "}
                      ›
                    </small>
                  </button>
                );
              })}
            </section>
          );
        })}
        {timelineIds.size > 0 && (
          <div className="monthly-footprint-footer">
            <button
              id="monthly-footprint-timeline"
              type="button"
              className="monthly-footprint-link"
              aria-haspopup="dialog"
              onClick={onTimelinePicker}
            >
              습관별 기록 보기 <ChevronRight size={15} aria-hidden="true" />
            </button>
          </div>
        )}
      </section>
      {hero && (
        <CalendarShare
          key={[month, points, stats.days, stats.total, hero.art.homeSrc].join(
            ":",
          )}
          nativeShare={source.nativeShare}
          nativeSave={source.nativeSave}
          data={{
            month,
            points,
            days: stats.days,
            total: stats.total,
            art: hero.art.homeSrc,
          }}
        />
      )}
    </>
  );
}
