import { useEffect, useState } from "react";
import {
  CalendarDays,
  ChevronRight,
  CircleCheck,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { ruleUnit } from "@/lib/habits/weekly-labels";
import type { WeeklyBook, Week } from "@/lib/habits/weekly";
import { weeklyBonus } from "@/lib/habits/weekly-policy";
import {
  insight,
  recentWeeks,
  streak,
  weekRange,
} from "@/lib/habits/week-trend";
import type { CalendarChoice } from "@/lib/habits/calendar-summary";
import type { WeeklyPage } from "./weekly-habits";

export function WeeklyReview({
  today,
  book,
  open,
  beforeBonus,
  week,
  onCalendar,
  onVisit,
}: {
  today: string;
  book: WeeklyBook;
  open: (p: WeeklyPage) => void;
  beforeBonus?: number;
  week?: string;
  onVisit: () => void;
  onCalendar?: (c: CalendarChoice) => void;
}) {
  useEffect(() => {
    onVisit();
  }, [onVisit]);
  const periods = recentWeeks(book, today);
  const [selection, select] = useState("");
  const active = periods.find((p) => p.start === selection) ?? periods[3];
  const { start, rows } = active;
  const last = active === periods[3];
  const runs = new Map(rows.map((w) => [w.habit, streak(book, w, today)]));
  const note = insight(book, active, today, runs);
  const hasGoals = periods.some((p) =>
    p.rows.some((w) => w.rule.mode === "goal"),
  );
  const bonus = weeklyBonus(rows.filter((w) => w.eligible).map((w) => w.habit));
  const delta =
    week === start && beforeBonus !== undefined
      ? bonus - beforeBonus
      : undefined;
  const pending = rows.filter(
    (w) => w.status === "pending" && !book.definition(w.habit, today)?.archived,
  );
  const detail = (w: Week) => {
    const run = runs.get(w.habit) ?? 0;
    const complete = w.status === "achieved" || !!w.eligible;
    const state =
      w.status === "exempt"
        ? "첫 주는 기록만"
        : w.status === "over"
          ? "한도 초과"
          : w.status === "unconfirmed"
            ? "미확인"
            : w.status === "pending"
              ? "확인 전"
              : run > 1
                ? run + "주 연속 달성"
                : w.eligible
                  ? "확인 완료"
                  : complete
                    ? "목표 달성"
                    : "";
    return (
      <article key={w.habit} className="wr-item">
        <button
          className="wr-detail"
          onClick={() =>
            open(
              last &&
                w.rule.mode === "limit" &&
                !w.partial &&
                !book.definition(w.habit, today)?.archived
                ? { type: "confirm" }
                : { type: "detail", habit: w.habit, date: start },
            )
          }
        >
          <span className="wk-icon">{w.settings.icon}</span>
          <span className="wk-name">
            {w.settings.title}
            {state && (
              <small className={complete ? "wk-gold" : ""}>{state}</small>
            )}
          </span>
          <span>
            {w.count} / {w.rule.n}
            {ruleUnit(w.rule)}
            {w.rule.mode === "limit" ? " 이하" : ""}
          </span>
          {complete && (
            <CircleCheck size={17} aria-hidden="true" className="wk-gold" />
          )}
        </button>
        {onCalendar && (
          <button
            className="wr-cal"
            aria-label={w.settings.title + " 달력에서 보기"}
            onClick={() =>
              onCalendar({
                id: w.habit,
                title: w.settings.title,
                icon: w.settings.icon,
                kind: w.rule.mode,
              })
            }
          >
            <CalendarDays size={17} />
          </button>
        )}
      </article>
    );
  };
  const limits = rows.filter(
    (w) => w.rule.mode === "limit" && !pending.includes(w),
  );
  return (
    <div className="wr">
      <section className="wr-panel">
        <h3>{hasGoals ? "최근 4주 목표 달성률" : "최근 4주 기록"}</h3>
        <div className="wr-chart">
          {periods.map((p) => (
            <button
              key={p.start}
              aria-pressed={p === active}
              aria-label={
                weekRange(p.start, today) +
                (p.total
                  ? ` 목표 ${p.total}개 중 ${p.count}개 달성`
                  : p.rows.length
                    ? " 평가 대상 없음"
                    : " 기록 없음")
              }
              onClick={() => select(p.start)}
            >
              {hasGoals && (
                <>
                  <b>{p.total ? p.count + " / " + p.total : "—"}</b>
                  <i
                    data-full={p.percent === 100}
                    style={{ height: (p.percent ?? 0) * 0.74 }}
                  />
                </>
              )}
              <span>{p.start.slice(5).replace("-", ".")}</span>
            </button>
          ))}
        </div>
        {note && (
          <p className="wr-note">
            <Sparkles size={18} />
            {note}
          </p>
        )}
      </section>
      <div aria-live="polite">
        <h3>
          {last ? "지난주" : "선택한 주"}{" "}
          <small>{weekRange(start, today)}</small>
        </h3>
        {!rows.length && <p>이 주에는 주간 습관이 없어요.</p>}
        {rows.some((w) => w.rule.mode === "goal") && (
          <div className="wr-list">
            {rows.filter((w) => w.rule.mode === "goal").map(detail)}
          </div>
        )}
        {!!limits.length && (
          <div className="wr-list wr-limit">{limits.map(detail)}</div>
        )}
        {bonus > 0 && <p className="wk-gold">제한 습관 별빛 +{bonus}점</p>}
        {delta !== undefined && (
          <p role="status">
            {delta
              ? "이번 변경으로 별빛 " + (delta > 0 ? "+" : "") + delta + "점"
              : "별빛 변동 없음"}
          </p>
        )}
      </div>
      {!!pending.length && (
        <button className="wr-verify" onClick={() => open({ type: "confirm" })}>
          <ShieldCheck size={20} />
          지난주 기록 {pending.length}개 확인하기
          <ChevronRight size={18} />
        </button>
      )}
    </div>
  );
}
