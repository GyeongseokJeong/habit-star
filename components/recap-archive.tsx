import {
  calendarGrowth,
  archiveArt,
} from "@/lib/constellation/calendar-growth";
import { annualSummary } from "@/lib/habits/recap";
import { useState, useEffect, useMemo } from "react";
import {
  ArrowLeft,
  Sparkles,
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
import {
  lastYear,
  openAnnual,
  rememberTab,
  seen,
  seenKey,
  type CalendarReturn,
} from "./recap-preferences";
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
  returned,
  source,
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
  source: RecapSource;
  returned: CalendarReturn | null;
  entries: string[];
  browse: Browse;
  onOpen: (p: string) => void;
}) {
  const [folded, fold] = useState(!!returned);
  const [highlight, show] = useState(
    () => !!returned && returned.hintUntil > Date.now(),
  );
  useEffect(() => {
    if (!highlight || !returned) return;
    const timer = window.setTimeout(
      () => show(false),
      Math.max(0, returned.hintUntil - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [returned, highlight]);
  const current = month === today.slice(0, 7);
  const open = entries.length > 0 && !folded;
  const fresh = entries.filter(
    (p) =>
      (p === lastYear(today) || p === previousMonth(today)) &&
      !seen(seenKey(scope, p)),
  );
  const coverPeriod = open && current ? entries[0] : undefined;
  const cover = useMemo(
    () =>
      coverPeriod
        ? calendarGrowth(source.state, source.growth, coverPeriod, today)
            .items[0]?.art.homeSrc
        : undefined,
    [source.state, source.growth, coverPeriod, today],
  );
  const label =
    fresh.length > 1
      ? "새로운 결산 2개"
      : fresh.length
        ? "새 결산 · " +
          title(fresh[0]) +
          (fresh[0].length === 4 ? " 결산" : " 월간 결산")
        : "월간 결산 · 연간 결산";
  return (
    <section
      className={
        "rec-vault" +
        (open ? " expanded" : "") +
        (highlight ? " first-return" : "") +
        (fresh.length ? " pending" : "")
      }
      aria-label="결산"
    >
      {cover && (
        <div
          aria-hidden="true"
          className="vault-cover"
          style={{ backgroundImage: 'url("' + cover + '")' }}
        />
      )}
      <div className="vault-top">
        <button
          id="rec-browse"
          onClick={() =>
            browse({
              annual: current ? openAnnual(scope, fresh) : false,
              year: (current ? previousMonth(month) : month).slice(0, 4),
              scroll: 0,
            })
          }
        >
          <Archive size={19} aria-hidden="true" />
          <span>
            별빛 보관함{fresh.length > 0 && <i aria-hidden="true" />}
            {!open && highlight && (
              <small>지난 결산은 여기서 다시 볼 수 있어요</small>
            )}
            {!open && (!highlight || fresh.length > 0) && (
              <small aria-live="polite">{label}</small>
            )}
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
  const earned = new Set(
    source.growth.days
      .filter((d) => d.points > 0)
      .map((d) => d.day.slice(0, 7)),
  );
  for (const day of [...Object.keys(history), ...book.days, ...earned]) {
    const p = day.slice(0, 7);
    if (closedPeriod(p, today)) months.add(p);
  }
  return [...months]
    .sort()
    .reverse()
    .filter(
      (p) =>
        earned.has(p) || calendarSummary(history, book, p, today).total > 0,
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
  const years = useMemo(
    () => [...new Set(months.map((m) => m.slice(0, 4)))],
    [months],
  );
  // If a returning user has no finished records this year, open the nearest populated year.
  const year = years.find((y) => y <= view.year) ?? years.at(-1) ?? view.year;
  const currentMonth = Number(today.slice(5, 7));
  const opens = view.annual ? 1 : (currentMonth % 12) + 1;
  useEffect(() => rememberTab(scope, view.annual), [scope, view.annual]);
  const freshMonth = previousMonth(today),
    freshYear = lastYear(today);
  const alerts = [
    months.includes(freshMonth) && !seen(seenKey(scope, freshMonth)),
    years.includes(freshYear) && !seen(seenKey(scope, freshYear)),
  ];
  const visible = useMemo(
    () =>
      view.annual
        ? years.filter((y) => closedPeriod(y, today))
        : months.filter((m) => m.startsWith(year)),
    [months, years, year, today, view.annual],
  );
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
        {[false, true].map((annual, index) => (
          <button
            key={String(annual)}
            aria-pressed={view.annual === annual}
            onClick={() => change({ ...view, annual, scroll: 0 })}
          >
            {annual ? "연간 결산" : "월간 결산"}
            {alerts[index] && (
              <>
                <i aria-hidden="true" />
                <span className="sr-only">새 결산 있음</span>
              </>
            )}
          </button>
        ))}
      </div>
      {!view.annual && months.length > 0 && (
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
        <div className="vault-empty">
          <Sparkles size={30} aria-hidden="true" />
          <h2>첫 별빛을 모으고 있어요</h2>
          <p>
            {view.annual ? "올해" : currentMonth + "월"}의 실천 기록은
            <br />
            {opens}월 2일 오전 5시부터 볼 수 있어요.
          </p>
        </div>
      )}
      <ArchiveRows
        periods={visible}
        annual={view.annual}
        source={source}
        history={history}
        book={book}
        today={today}
        scope={scope}
        onOpen={onOpen}
      />
    </article>
  );
}

function ArchiveRows({
  periods,
  annual,
  source,
  history,
  book,
  today,
  scope,
  onOpen,
}: Inputs & { periods: string[]; annual: boolean }) {
  const { state, growth } = source;
  const records = useMemo(
    () =>
      periods.map((period) => {
        const { items, points } = calendarGrowth(state, growth, period, today);
        const days = annual
          ? annualSummary(history, book, period, today)?.days
          : calendarSummary(history, book, period, today).days;
        return { period, days, points, art: archiveArt(items, annual) };
      }),
    [periods, state, growth, today, history, book, annual],
  );
  if (!records.length) return null;
  return (
    <div className={"vault-list" + (annual ? " yearly" : "")}>
      <div className="vault-columns vault-labels" aria-hidden="true">
        <span>{annual ? "연도" : "월"}</span>
        <span>실천한 날</span>
        <span>모은 별빛</span>
      </div>
      <div>
        {records.map(({ period, days, points, art }) => {
          const isNew =
            (period === previousMonth(today) || period === lastYear(today)) &&
            !seen(seenKey(scope, period));
          const label = annual ? period + "년" : title(period);
          return (
            <button
              className="vault-columns vault-record"
              id={"rec-" + period}
              key={period}
              onClick={() => onOpen(period)}
              aria-label={[
                label + " 결산 보기",
                isNew ? "새 결산" : "",
                art
                  ? art.label +
                    (annual ? "" : " " + art.art.stage + "단계 성장")
                  : "",
                days + "일 실천",
                "별빛 " + points + "점",
              ]
                .filter(Boolean)
                .join(", ")}
            >
              <span className="vault-period">
                <span className="vault-track" aria-hidden="true">
                  {art ? (
                    <i
                      className="vault-medal"
                      style={{
                        backgroundImage: 'url("' + art.art.homeSrc + '")',
                      }}
                    />
                  ) : (
                    <i className={isNew ? "unread" : ""} />
                  )}
                </span>
                <span className="vault-copy">
                  <span>
                    <b>{label}</b>
                    {isNew ? <small className="unread">새 결산</small> : null}
                    {!annual && art ? (
                      <small className="vault-stage">{art.art.stage}단계</small>
                    ) : null}
                  </span>
                  {annual && art && <small>{art.label}</small>}
                </span>
              </span>
              <span>{days}일</span>
              <span>{points.toLocaleString("ko-KR")}점</span>
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
