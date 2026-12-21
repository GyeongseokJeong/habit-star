import { useState } from "react";
import type { CalendarExport } from "./calendar-share";

import { ChevronRight, Sparkles } from "lucide-react";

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
export function CalendarFootprint({
  month,
  today,
  stats,
  book,
  timelineIds,
  onHabitTimeline,
  onTimelinePicker,
  onFilter,
  searchState,
}: {
  searchState?: { query: string; set: (query: string) => void };
  month: string;
  today: string;
  stats: CalendarSummary;
  book: WeeklyBook;
  timelineIds: ReadonlySet<string>;
  onHabitTimeline: (id: string) => void;
  onTimelinePicker: () => void;
  onFilter: (c: CalendarChoice) => void;
}) {
  const name = Number(month.slice(-2)) + "월";
  const [local, set] = useState("");
  const query = searchState?.query ?? local;
  const searchable = stats.list.length > 10;
  const matches = (h: CalendarChoice) =>
    !searchable ||
    h.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const ordinary = stats.ordinary.filter(matches);
  return (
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
      {searchable && (
        <input
          type="search"
          placeholder="습관 검색"
          aria-label="월간 습관 검색"
          value={query}
          onChange={(e) => (searchState?.set ?? set)(e.target.value)}
        />
      )}
      {searchable && !stats.list.some(matches) && <p>검색 결과가 없어요.</p>}
      {stats.total === 0 && (
        <p className="monthly-footprint-empty">아직 실천 기록이 없어요.</p>
      )}
      {ordinary.length > 0 && (
        <>
          <p className="cal-extra">일일 습관 {stats.daily}회 · 달성률순</p>
          <ul className="monthly-footprint-list">
            {ordinary.map((h) => {
              const percent = rate(h.count, h.planned) ?? 0;
              const content = (
                <>
                  <span className="monthly-footprint-emoji" aria-hidden="true">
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
        const rows = stats.list.filter((h) => h.kind === kind && matches(h));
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
                .filter((w) => w?.rule.mode === kind && w.status !== "exempt");
              const done = prior.filter(
                (w) => w?.eligible || w?.status === "achieved",
              ).length;
              return (
                <details key={h.id} className="rec-week-history">
                  <summary>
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
                  </summary>
                  {prior.map(
                    (w) =>
                      w && (
                        <p key={w.start}>
                          {w.start.slice(5)} – {w.end.slice(5)} · {w.count}회 ·{" "}
                          {w.status === "confirmed"
                            ? "준수 확인"
                            : w.status === "achieved"
                              ? "달성"
                              : w.status === "over"
                                ? "한도 초과"
                                : w.status === "missed"
                                  ? "목표 미달"
                                  : "미확인"}
                        </p>
                      ),
                  )}
                  <button onClick={() => onFilter(h)}>
                    {h.title} 달력에서 보기
                  </button>
                </details>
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
  );
}
