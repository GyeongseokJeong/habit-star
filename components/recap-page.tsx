import { ArchiveEntrance, type Browse } from "./recap-archive";
import {
  seen,
  seenKey,
  rememberOpen,
  lastYear,
  type CalendarReturn,
} from "./recap-preferences";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  ImageIcon,
  Sparkles,
} from "lucide-react";
import {
  calendarGrowth,
  archiveArt,
} from "@/lib/constellation/calendar-growth";
import {
  calendarSummary,
  type CalendarSummary,
} from "@/lib/habits/calendar-summary";
import {
  annualSummary,
  closedPeriod,
  monthHighlight,
  previousMonth,
} from "@/lib/habits/recap";
import type { History } from "@/lib/habits/domain";
import type { WeeklyBook } from "@/lib/habits/weekly";
import { CalendarFootprint, type RecapSource } from "./calendar-recap";
import type { RecapCache } from "./use-recap-card";
import { CalendarShare } from "./calendar-share";

type Common = {
  scope: string;
  source: RecapSource;
  today: string;
  history: History;
  book: WeeklyBook;
  onOpen: (period: string) => void;
};
type Art = ReturnType<typeof calendarGrowth>["items"][number];
type Year = NonNullable<ReturnType<typeof annualSummary>>;
const monthName = (s: string) => Number(s.slice(-2)) + "월";
function hasPoints(source: RecapSource, period: string) {
  return source.growth.days.some(
    (d) => d.points > 0 && d.day.startsWith(period + "-"),
  );
}

export function RecapEntries({
  returned,
  scope,
  browse,
  month,
  today,
  source,
  stats,
  history,
  book,
  onOpen,
}: Common & {
  returned: CalendarReturn | null;
  browse: Browse;
  month: string;
  stats: CalendarSummary;
}) {
  const current = today.slice(0, 7) === month;
  const target = current ? previousMonth(month) : month;
  const year = current ? lastYear(today) : target.slice(0, 4);
  const showMonth =
    closedPeriod(target, today) && (!current || !seen(seenKey(scope, target)));
  const showYear =
    closedPeriod(year, today) && (!current || !seen(seenKey(scope, year)));
  const eligible = useMemo(
    () =>
      showMonth &&
      (hasPoints(source, target) ||
        (current ? calendarSummary(history, book, target, today) : stats)
          .total > 0),
    [showMonth, current, stats, source.growth, history, book, target, today],
  );
  const annual = useMemo(
    () =>
      showYear &&
      (hasPoints(source, year) ||
        ([...Object.keys(history), ...book.days].some((d) =>
          d.startsWith(year + "-"),
        ) &&
          !!annualSummary(history, book, year, today)?.total)),
    [showYear, source.growth, year, history, book, today],
  );
  return (
    <ArchiveEntrance
      returned={
        returned?.scope === scope && returned.recordMonth === month
          ? returned
          : null
      }
      source={source}
      key={scope + month}
      scope={scope}
      today={today}
      month={month}
      browse={browse}
      onOpen={onOpen}
      entries={[...(annual ? [year] : []), ...(eligible ? [target] : [])]}
    />
  );
}

function Growth({ item }: { item: Art }) {
  return (
    <span>
      {item.before !== item.art.stage && item.before + "단계 → "}
      <b>{item.art.stage}단계</b>
    </span>
  );
}
function PeriodCards({
  items,
  selected,
  annual,
  choose,
}: {
  items: Art[];
  selected: string;
  annual: boolean;
  choose: (id: string) => void;
}) {
  const format = (d: string) =>
    annual ? d.slice(5).replace("-", ".") : String(Number(d.slice(-2))) + "일";
  return (
    <section className="rec-box rec-breakdown">
      <h3>{annual ? "한 해" : "이달"}의 성장 카드</h3>
      <details>
        <summary>카드별 적립 내역</summary>
        <p>
          {annual
            ? "별빛이 많은 순서로 보여줘요. 동점이면 성장 단계가 더 많이 오른 카드, 최근 적립한 카드 순이에요."
            : "단계가 오른 카드를 먼저 보여줘요. 그 안에서는 별빛이 많은 순서로, 동점이면 최근 적립한 순서로 보여줘요."}{" "}
          날짜는 해당 카드로 별빛을 모은 첫날과 마지막 날이에요. 원화를 바꿔
          봐도 기록과 현재 성장 카드는 그대로예요.
        </p>
      </details>
      <div className="rec-collections">
        {items.map((item) => (
          <button
            type="button"
            key={item.id}
            aria-pressed={item.id === selected}
            onClick={() => choose(item.id)}
          >
            <b>
              {item.label}
              <small>
                {item.ranges
                  .map(({ from, to }) =>
                    from === to
                      ? format(from)
                      : format(from) + "–" + format(to),
                  )
                  .join(" · ")}
              </small>
            </b>
            <Growth item={item} />
            <strong>+{item.points}점</strong>
          </button>
        ))}
      </div>
    </section>
  );
}
function Hero({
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
function Comparison({
  stats,
  prior,
  period,
}: {
  stats: CalendarSummary;
  prior: CalendarSummary;
  period: string;
}) {
  const diff = stats.days - prior.days;
  const habit = monthHighlight(stats);
  if (!stats.days) return <h3>실천 기록으로 별빛을 모았어요</h3>;
  return (
    <>
      <h3>
        {prior.days && diff > 0 ? (
          <>
            {monthName(previousMonth(period))}보다 <b>{diff}일 더</b> 실천했어요
          </>
        ) : (
          <>
            한 달 동안 <b>{stats.days}일</b> 실천했어요
          </>
        )}
      </h3>
      {prior.days > 0 &&
        [prior.days, stats.days].map((n, i) => (
          <div className="rec-bar" key={i}>
            <span>{monthName(i ? period : previousMonth(period))}</span>
            <div>
              <i
                style={{
                  width: (100 * n) / Math.max(stats.days, prior.days) + "%",
                }}
              />
            </div>
            <strong>{n}일</strong>
          </div>
        ))}
      {habit && (
        <Highlight
          icon={habit.icon}
          title={habit.title}
          caption="가장 꾸준히 실천한 습관"
          value={habit.days.size + "일"}
        />
      )}
    </>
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

function YearChart({
  year,
  source,
  onOpen,
  first,
}: {
  year: Year;
  source: RecapSource;
  onOpen: Common["onOpen"];
  first: boolean;
}) {
  const best = year.months.filter((m) => m.stats.days === year.peak);
  return (
    <section className="rec-box rec-year">
      <h3>
        월별 실천 일수 <small>막대를 눌러 결산 보기</small>
      </h3>
      <div className={"rec-chart" + (first ? " reveal" : "")}>
        {year.months.map(({ month, stats }, i) => {
          const enabled = !!stats.total || hasPoints(source, month);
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
              className={stats.days && stats.days === year.peak ? "peak" : ""}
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
      {year.peak > 0 && (
        <p>
          ✧{" "}
          <b>
            {best.length > 3
              ? best.length + "개월"
              : best.map((m) => monthName(m.month)).join(" · ")}
          </b>
          에 {best.length > 1 ? "각각 " : ""}
          {year.peak}일 실천했어요.
        </p>
      )}
      {year.longest && year.longest.length > 1 && (
        <Highlight
          icon={year.longest.icon}
          title={year.longest.title}
          caption="가장 오래 이어간 습관"
          value={"연속 " + year.longest.length + "일"}
        />
      )}
    </section>
  );
}

type Props = Common &
  Omit<React.ComponentProps<typeof CalendarFootprint>, "month" | "stats"> & {
    period: string;
    onBack: () => void;
    cache: RecapCache;
    restoreDetails: boolean;
  };
export function RecapPage({
  cache,
  period,
  scope,
  source,
  history,
  today,
  book,
  onOpen,
  onBack,
  restoreDetails,
  ...details
}: Props) {
  const [expanded, setExpanded] = useState(restoreDetails);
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
  const year = useMemo(
    () => annualSummary(history, book, period, today),
    [history, book, period, today],
  );
  const stats = useMemo(
    () => (year ? null : calendarSummary(history, book, period, today)),
    [year, history, book, period, today],
  );
  const prior = useMemo(
    () =>
      year
        ? null
        : calendarSummary(history, book, previousMonth(period), today),
    [year, history, book, period, today],
  );
  const { points, items } = useMemo(
    () => calendarGrowth(source.state, source.growth, period, today),
    [source.state, source.growth, period, today],
  );
  const { days, total } = year ?? stats!;
  const ordered = year
    ? items
    : [...items].sort(
        (a, b) =>
          Number(b.art.stage > b.before) - Number(a.art.stage > a.before),
      );
  const [display, setDisplay] = useState("");
  const hero =
    ordered.find((i) => i.id === display) ??
    archiveArt(items, !!year) ??
    items[0];
  const art = items.find((item) => item.id === chosen) ?? hero;
  const card = art && {
    period,
    days,
    total,
    points,
    art: art.art.homeSrc,
    collection: art.id,
    stage: art.art.stage,
    monthlyDays: year?.months.map((m) => m.stats.days),
  };
  const back = () => {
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
      </header>
      {!total && !points ? (
        <p>이 기간에는 실천 기록이 없어요.</p>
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
          <Hero
            period={period}
            hero={hero}
            days={days}
            total={total}
            points={points}
            first={first}
          />
          {hero && (
            <PeriodCards
              items={ordered}
              selected={hero.id}
              annual={!!year}
              choose={(id) => {
                setDisplay(id);
                choose(id);
                setFirst(false);
              }}
            />
          )}
          {year ? (
            <YearChart
              year={year}
              source={source}
              onOpen={onOpen}
              first={first}
            />
          ) : (
            stats &&
            prior && (
              <section className="rec-box cal-recap">
                <Comparison stats={stats} prior={prior} period={period} />
                <details
                  open={expanded}
                  onToggle={(e) => setExpanded(e.currentTarget.open)}
                >
                  <summary>
                    습관별 상세 기록 <ChevronRight size={16} />
                  </summary>
                  <CalendarFootprint
                    month={period}
                    stats={stats}
                    book={book}
                    today={today}
                    {...details}
                  />
                </details>
              </section>
            )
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
          {!year && closedPeriod(yearKey, today) && (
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
