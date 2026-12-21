import { useState, useEffect, useMemo } from "react";
import {
  ArrowLeft,
  Archive,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
} from "lucide-react";
import type { RecapSource } from "./calendar-recap";
import type { History } from "@/lib/habits/domain";
import type { WeeklyBook } from "@/lib/habits/weekly";
import { calendarSummary } from "@/lib/habits/calendar-summary";
import { closedPeriod, previousMonth } from "@/lib/habits/recap";
import { seen, seenKey } from "./recap-preferences";
export type ArchiveView = { annual: boolean; year: string; scroll: number };
export type Browse = (view: ArchiveView) => void;
type Inputs = {
  today: string;
  source: RecapSource;
  history: History;
  book: WeeklyBook;
  scope: string;
  onOpen: (period: string) => void;
};
export const title = (p: string) =>
  p.length === 4 ? p + "년 연간" : Number(p.slice(-2)) + "월";
export function ArchiveEntrance({
  today,
  month,
  scope,
  entries,
  browse,
  onOpen,
}: {
  today: string;
  month: string;
  scope: string;
  entries: string[];
  browse: Browse;
  onOpen: (p: string) => void;
}) {
  const [folded, fold] = useState(false);
  const current = month === today.slice(0, 7);
  const open = entries.length > 0 && !folded;
  const fresh = entries.filter((p) => !seen(seenKey(scope, p)));
  const label = fresh.length ? "새 결산 있음" : "월간 결산 · 연간 결산";
  return (
    <section
      className={"rec-vault" + (open ? " expanded" : "")}
      aria-label="결산"
    >
      <div className="vault-top">
        <button
          id="rec-browse"
          onClick={() =>
            browse({
              annual: fresh.some((p) => p.length === 4),
              year: (current ? previousMonth(month) : month).slice(0, 4),
              scroll: 0,
            })
          }
        >
          <Archive size={19} aria-hidden="true" />
          <span>
            별빛 보관함{fresh.length > 0 && <i aria-hidden="true" />}
            {!open && <small>{label}</small>}
          </span>
          {!open && <ChevronRight size={17} aria-hidden="true" />}
        </button>
        {open && (
          <button
            aria-label="보관함 접기"
            onClick={() => {
              fold(true);
              document
                .getElementById("rec-browse")
                ?.focus({ preventScroll: true });
            }}
          >
            <ChevronDown size={18} />
          </button>
        )}
      </div>
      {open &&
        entries.map((p) => (
          <button
            className="rec-entry"
            id={"rec-" + p}
            key={p}
            onClick={() => onOpen(p)}
          >
            {title(p)} 결산 보기
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        ))}
    </section>
  );
}

function listMonths(
  history: History,
  book: WeeklyBook,
  source: RecapSource,
  today: string,
) {
  const months = new Set<string>();
  for (const day of [
    ...Object.keys(history),
    ...book.days,
    ...source.growth.days.map((d) => d.day),
  ]) {
    const p = day.slice(0, 7);
    if (closedPeriod(p, today)) months.add(p);
  }
  return [...months]
    .sort()
    .reverse()
    .filter(
      (p) =>
        source.growth.days.some((d) => d.day.startsWith(p) && d.points > 0) ||
        calendarSummary(history, book, p, today).total > 0,
    );
}

export function RecapArchive({
  view,
  change,
  back,
  scope,
  source,
  history,
  book,
  today,
  onOpen,
}: Inputs & { view: ArchiveView; change: Browse; back: () => void }) {
  const months = useMemo(
    () => listMonths(history, book, source, today),
    [history, book, source.growth, today],
  );
  const years = [...new Set(months.map((m) => m.slice(0, 4)))];
  const annual = years.filter((y) => closedPeriod(y, today));
  const { year } = view;
  const visible = view.annual
    ? annual
    : months.filter((m) => m.startsWith(year));
  const older = years.find((y) => y < year),
    newer = years.filter((y) => y > year).at(-1);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) back();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [back]);
  return (
    <article className="rec-page rec-archive">
      <header>
        <button id="rec-back" aria-label="뒤로 가기" onClick={back}>
          <ArrowLeft size={21} />
        </button>
        <h1>별빛 보관함</h1>
      </header>
      <div className="vault-tabs">
        {[false, true].map((annual) => (
          <button
            key={String(annual)}
            aria-pressed={view.annual === annual}
            onClick={() => change({ ...view, annual, scroll: 0 })}
          >
            {annual ? "연간 결산" : "월간 결산"}
          </button>
        ))}
      </div>
      {!view.annual && (
        <div className="vault-year">
          <h2>{year}년</h2>
          <button
            disabled={!older}
            aria-label="이전 연도"
            onClick={() => older && change({ ...view, year: older, scroll: 0 })}
          >
            <ChevronLeft size={17} />
          </button>
          <button
            disabled={!newer}
            aria-label="다음 연도"
            onClick={() => newer && change({ ...view, year: newer, scroll: 0 })}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      )}
      {!visible.length && (
        <p className="vault-empty">
          {view.annual
            ? "아직 연간 결산이 없어요."
            : "이 해의 월간 결산이 없어요."}
        </p>
      )}
      <div>
        {visible.map((p) => (
          <button
            className="vault-record"
            key={p}
            id={"rec-" + p}
            onClick={() => onOpen(p)}
          >
            {title(p)} 결산 보기
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
    </article>
  );
}
