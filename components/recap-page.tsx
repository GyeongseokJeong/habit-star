import { seen, seenKey, rememberOpen } from "./recap-preferences";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  ChevronRight,
  ImageIcon,
  Sparkles,
  Info,
} from "lucide-react";
import { RecapSheet, type RecapPopup } from "./recap-sheet";
import type { Archive, Report } from "@/lib/habits/sealed-recap";
import type { CalendarExport } from "./calendar-share";
import type { RecapCache } from "./use-recap-card";
import { CalendarShare } from "./calendar-share";
type Art = Pick<Report["items"][number], "id" | "art" | "before" | "label" | "remaining">;
export function recapCardData(
  { period, days, total, points, months }: Pick<Report, "period" | "days" | "total" | "points" | "months">,
  art: Art,
) {
  return {
    period,
    days,
    total,
    points,
    art: art.art.homeSrc,
    collection: art.id,
    stage: art.art.stage,
    monthlyDays: months?.map((m) => m.days),
  };
}
const monthName = (s: string) => Number(s.slice(-2)) + "월";
function Growth({ item }: { item: Art }) {
  return (
    <span>
      {item.before !== item.art.stage && item.before + "단계 → "}
      <b>{item.art.stage}단계</b>
    </span>
  );
}
export function RecapHero({
  period,
  hero,
  days,
  total,
  points,
  first,
}: {
  period: string;
  hero?: Art;
  days: number;
  total: number;
  points: number;
  first: boolean;
}) {
  const year = period.length === 4;
  return (
    <section className="rec-hero">
      <div
        className="rec-art"
        style={
          hero
            ? {
                backgroundImage:
                  'linear-gradient(90deg,#0a102bd9,transparent 72%),url("' +
                  hero.art.homeSrc +
                  '")',
              }
            : undefined
        }
      >
        <small>{period.slice(0, 4)}년</small>
        <h2>{year ? "한 해" : monthName(period)}의 별빛</h2>
        {hero && (
          <>
            <span>{hero.label}</span>
            <div className="rec-level">
              <Growth item={hero} />
              {!year &&
                hero.before === hero.art.stage &&
                hero.remaining > 0 && (
                  <small>다음 단계까지 {hero.remaining}점</small>
                )}
              {first && hero.before < hero.art.stage && (
                <Sparkles size={15} aria-hidden="true" />
              )}
            </div>
          </>
        )}
      </div>
      <div className="rec-metrics">
        {[days, total, points].map((n, i) => (
          <div key={i}>
            <strong>{n.toLocaleString("ko-KR")}</strong>
            {["일", "회", "점"][i]}
            <small>{["실천한 날", "총 실천", "모은 별빛"][i]}</small>
          </div>
        ))}
      </div>
    </section>
  );
}
function Highlight({
  icon,
  title,
  caption,
  value,
}: {
  icon: string;
  title: string;
  caption: string;
  value: string;
}) {
  return (
    <div className="rec-highlight">
      <span aria-hidden="true">{icon}</span>
      <div>
        <small>{caption}</small>
        {title}
      </div>
      <strong>{value}</strong>
    </div>
  );
}

export function YearChart({
  months,
  onOpen,
  first,
}: {
  months: NonNullable<Report["months"]>;
  onOpen: (p: string) => void;
  first: boolean;
}) {
  const peak = Math.max(...months.map((m) => m.days));
  const best = months.filter((m) => m.days === peak);
  return (
    <section className="rec-box rec-year">
      <h3>
        월별 실천 일수 <small>월을 눌러 결산 보기</small>
      </h3>
      <div className={"rec-chart" + (first ? " reveal" : "")}>
        {months.map((stats, i) => {
          const month = stats.month;
          const enabled = !!stats.total || !!stats.points;
          return (
            <button
              key={month}
              disabled={!enabled}
              aria-label={
                monthName(month) +
                " " +
                stats.days +
                "일" +
                (enabled ? ", 월간 결산 보기" : "")
              }
              onClick={() => onOpen(month)}
              className={stats.days && stats.days === peak ? "peak" : ""}
            >
              <i
                style={{
                  height: Math.max(3, stats.days * 1.8),
                  animationDelay: i * 45 + "ms",
                }}
              />
              {i + 1}
            </button>
          );
        })}
      </div>
      {peak > 0 && (
        <p>
          ✧{" "}
          <b>
            {best.length > 3
              ? best.length + "개월"
              : best.map((m) => monthName(m.month)).join(" · ")}
          </b>
          에 {best.length > 1 ? "각각 " : ""}
          {peak}일 실천했어요.
        </p>
      )}
    </section>
  );
}
type Props = {
  period: string;
  scope: string;
  reports: Archive["reports"];
  source: CalendarExport;
  onBack: () => void;
  onArchive: () => void;
  onOpen: (period: string) => void;
  cache: RecapCache;
};
export function RecapPage({
  cache,
  period,
  scope,
  source,
  reports,
  onOpen,
  onBack,
  onArchive,
}: Props) {
  const [sheet, setSheet] = useState<RecapPopup | null>(null);
  const [preview, setPreview] = useState(false);
  const [chosen, choose] = useState("");
  const options = useRef<HTMLDivElement>(null);
  const pendingScroll = useRef<number | null>(null);

  // Changing the PNG remounts CalendarShare. Restore only the horizontal
  // strip before paint, accounting for the check mark moving between buttons.
  useLayoutEffect(() => {
    const left = pendingScroll.current;
    pendingScroll.current = null;
    const strip = options.current;
    if (left === null || !strip) return;
    const selected = strip.querySelector<HTMLButtonElement>(
      '[aria-pressed="true"]',
    );
    if (!selected) return;
    strip.scrollLeft = left;
    const bounds = strip.getBoundingClientRect();
    const button = selected.getBoundingClientRect();
    if (button.left < bounds.left)
      strip.scrollLeft -= Math.ceil(bounds.left - button.left);
    else if (button.right > bounds.right)
      strip.scrollLeft += Math.ceil(button.right - bounds.right);
    selected.focus({ preventScroll: true });
  }, [chosen]);
  const key = seenKey(scope, period);
  const [first, setFirst] = useState(() => !seen(key));
  const report = reports[period];
  const { days, total, items, points, months, rows } = report;
  const year = !!months;
  const habit = rows.find((r) => r.kind !== "limit" && r.days);
  const ordered = year
    ? items
    : [...items].sort(
        (a, b) =>
          Number(b.art.stage > b.before) - Number(a.art.stage > a.before),
      );
  const hero = ordered[0];
  const art = items.find((item) => item.id === chosen) ?? hero;
  const card = art && recapCardData(report, art);
  const back = () => {
    if (sheet) {
      setSheet(null);
      return;
    }
    if (preview) {
      setPreview(false);
      setFirst(false);
      requestAnimationFrame(() => document.getElementById("rec-make")?.focus());
    } else onBack();
  };
  useEffect(() => {
    if (!total && !points) return;
    rememberOpen(key);
  }, [key, total, points]);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) back();
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  });
  const yearKey = period.slice(0, 4);
  return (
    <article className="rec-page">
      <header>
        <button id="rec-back" aria-label="뒤로 가기" onClick={back}>
          <ArrowLeft size={21} />
        </button>
        <h1>
          {year ? "연간" : "월간"} 결산{preview ? " 카드" : ""}
        </h1>
        {!preview && (
          <button
            className="rec-info"
            aria-label="결산 도움말"
            aria-haspopup="dialog"
            onClick={(e) =>
              setSheet({ kind: "help", trigger: e.currentTarget })
            }
          >
            <Info size={19} />
          </button>
        )}
      </header>
      {sheet && (
        <RecapSheet
          report={report}
          popup={sheet}
          close={() => setSheet(null)}
        />
      )}
      {!total && !points ? (
        <section className="rec-box rec-empty">
          <CalendarDays size={26} aria-hidden="true" />
          <h2>
            {year ? yearKey + "년" : monthName(period)}에는 실천 기록이 없어요.
          </h2>
          <p>기록이 있는 {year ? "해" : "달"}의 결산을 확인해 보세요.</p>
          <button type="button" onClick={onArchive}>
            보관함 보기 <ChevronRight size={16} aria-hidden="true" />
          </button>
        </section>
      ) : preview && card ? (
        <CalendarShare
          cache={cache}
          key={JSON.stringify(card)}
          data={card}
          online={source.online}
          nativeSave={source.nativeSave}
          nativeShare={source.nativeShare}
        >
          {items.length > 1 && (
            <fieldset>
              <legend>카드에 담을 별자리</legend>
              <div ref={options} className="rec-options">
                {ordered.map((item) => (
                  <button
                    key={item.id}
                    aria-pressed={art.id === item.id}
                    onClick={() => {
                      if (art.id === item.id) return;
                      pendingScroll.current = options.current?.scrollLeft ?? 0;
                      choose(item.id);
                    }}
                  >
                    {item.label}
                    {art.id === item.id && (
                      <Check size={15} aria-hidden="true" />
                    )}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
        </CalendarShare>
      ) : (
        <>
          <RecapHero
            period={period}
            hero={hero}
            days={days}
            total={total}
            points={points}
            first={first}
          />
          {months && (
            <YearChart months={months} onOpen={onOpen} first={first} />
          )}
          {!!rows.length && (
            <section className="rec-box rec-highlights">
              {habit && (
                <Highlight
                  icon={habit.icon}
                  title={habit.title}
                  caption="가장 꾸준했던 습관"
                  value={habit.days + "일"}
                />
              )}
              <button
                type="button"
                className="rec-records"
                aria-haspopup="dialog"
                onClick={(e) =>
                  setSheet({ kind: "records", trigger: e.currentTarget })
                }
              >
                습관별 기록 <span>{rows.length}개</span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </section>
          )}
          {card && (
            <button
              id="rec-make"
              className="rec-make"
              onClick={() => {
                setPreview(true);
                window.scrollTo(0, 0);
                document.getElementById("rec-back")?.focus();
              }}
            >
              <ImageIcon size={18} />
              결산 카드 만들기
            </button>
          )}
          {!year && reports[yearKey] && (
            <button className="rec-annual" onClick={() => onOpen(yearKey)}>
              <Sparkles size={16} />
              {yearKey}년 연간 결산 보기
              <ChevronRight size={16} />
            </button>
          )}
        </>
      )}
    </article>
  );
}
