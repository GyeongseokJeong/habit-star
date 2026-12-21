import { archiveArt } from "@/lib/constellation/calendar-growth";
import type { Archive } from "@/lib/habits/sealed-recap";
import { useEffect, useMemo } from "react";
import { Sparkles, ChevronRight, ChevronLeft } from "lucide-react";
import { closedPeriod, previousMonth } from "@/lib/habits/recap";
import { lastYear, rememberTab, seen, seenKey } from "./recap-preferences";
export type ArchiveView = { annual: boolean; year: string; scroll: number };
export type Browse = (view: ArchiveView) => void;
type Inputs = {
  today: string;
  reports: Archive["reports"];
  scope: string;
  onOpen: (period: string) => void;
};
export const title = (p: string) =>
  p.length === 4 ? p + "년 연간" : Number(p.slice(-2)) + "월";
export function RecapArchive({
  navigation,
  notice,
  view,
  change,
  back,
  scope,
  reports,
  today,
  onOpen,
}: Inputs & {
  navigation: React.ReactNode;
  notice?: React.ReactNode;
  view: ArchiveView;
  change: Browse;
  back: () => void;
}) {
  const months = useMemo(
    () =>
      Object.keys(reports)
        .filter((p) => p.length === 7 && closedPeriod(p, today))
        .sort()
        .reverse(),
    [reports, today],
  );
  const years = useMemo(
    () => [...new Set(months.map((m) => m.slice(0, 4)))],
    [months],
  );
  // If a returning user has no finished records this year, open the nearest populated year.
  const year = years.find((y) => y <= view.year) ?? years.at(-1) ?? view.year;
  const currentMonth = Number(today.slice(5, 7));
  const closing = today.endsWith("-01") && (!view.annual || currentMonth === 1);
  const opens = view.annual
    ? 1
    : closing
      ? currentMonth
      : (currentMonth % 12) + 1;
  useEffect(() => rememberTab(scope, view.annual), [scope, view.annual]);
  const freshMonth = previousMonth(today),
    freshYear = lastYear(today);
  const alerts = [
    months.includes(freshMonth) && !seen(seenKey(scope, freshMonth)),
    closedPeriod(freshYear, today) &&
      years.includes(freshYear) &&
      !seen(seenKey(scope, freshYear)),
  ];
  const visible = useMemo(
    () =>
      view.annual
        ? years.filter((y) => reports[y] && closedPeriod(y, today))
        : months.filter((m) => m.startsWith(year)),
    [months, years, year, today, view.annual, reports],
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
      {navigation}
      <h2 className="sr-only">별빛 보관함</h2>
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
      {notice}
      {!notice && !visible.length && (
        <div className="vault-empty">
          <Sparkles size={30} aria-hidden="true" />
          <h2>첫 별빛을 모으고 있어요</h2>
          <p>
            {view.annual
              ? closing
                ? "지난해"
                : "올해"
              : closing
                ? "지난달"
                : currentMonth + "월"}
            의 실천 기록은
            <br />
            {opens}월 2일 오전 5시부터 볼 수 있어요.
          </p>
        </div>
      )}
      <ArchiveRows
        periods={visible}
        annual={view.annual}
        reports={reports}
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
  reports,
  today,
  scope,
  onOpen,
}: Inputs & { periods: string[]; annual: boolean }) {
  const records = periods.map((period) => {
    const { items, points, days } = reports[period];
    return {
      period,
      days,
      points,
      art: archiveArt(items, annual),
      advances: items.filter((i) => i.art.stage > i.before).length,
    };
  });
  if (!records.length) return null;
  return (
    <div className={"vault-list" + (annual ? " yearly" : "")}>
      <div className="vault-columns vault-labels" aria-hidden="true">
        <span>{annual ? "연도" : "월"}</span>
        <span>실천한 날</span>
        <span>모은 별빛</span>
      </div>
      <div>
        {records.map(({ period, days, points, art, advances }) => {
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
                !annual && advances > 1
                  ? "카드 " + advances + "개 성장"
                  : art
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
                  <i className={isNew ? "unread" : ""} />
                </span>
                <span className="vault-copy">
                  <span>
                    <b>{label}</b>
                    {isNew ? <small className="unread">새 결산</small> : null}
                    {!annual && art ? (
                      <small className="vault-stage">
                        {advances > 1
                          ? "카드 " + advances + "개 성장"
                          : art.art.stage + "단계 달성"}
                      </small>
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
