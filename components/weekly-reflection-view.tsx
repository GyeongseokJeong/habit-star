import type { RecordFeedback } from "@/lib/habits/detail-record";
import { HabitDetail } from "./habit-detail";
import { TIME_GROUP_LABELS } from "@/lib/habits/time-tab";
import { useState, useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Pin,
  RotateCcw,
} from "lucide-react";
import {
  dailyCells,
  dailyRange,
  dates,
  reviewRows,
  reviewStatus,
  tally,
  weeklyPreview,
  type Item,
} from "@/lib/habits/review";
import { ReviewGraph, shortDate, weekday } from "./review-graph";
import { type EditContext, ReviewSheet } from "./review-sheet";
import { addCalendarDays as shift } from "@/lib/habits/record-day";
import { isScheduled, type History, type Habit } from "@/lib/habits/domain";
import { formatReflectionSchedule } from "@/lib/habits/weekly-reflection";
import { describeWeek } from "@/lib/habits/detail-week";
import { editable } from "@/lib/habits/record-window";
import { weekStart } from "@/lib/habits/weekly-policy";
import { ruleLabel, ruleUnit } from "@/lib/habits/weekly-labels";
import type { WeeklyBook, Week } from "@/lib/habits/weekly";
import { resultLabel } from "./weekly-habits";
import { StarlitClosingFooter } from "./starlit-closing-footer";

type Props = {
  comparison?: boolean;
  nav: ReactNode;
  context: EditContext;
  history: History;
  book: WeeklyBook;
  habits: Habit[];
  pins: string[];
  pin: (id: string) => void;
  initial?: Item & { day: string };
  back: () => void;
  confirm: () => void;
  settings: (item: Item) => void;
  calendar: (item: Item, day: string) => void;
};
const success = (w?: Week) =>
  w?.status === "achieved" || w?.status === "confirmed";
const pending = (w?: Week) =>
  w?.status === "pending" || w?.status === "unconfirmed";
function Heading({
  title,
  back,
  today,
}: {
  title: string;
  back: () => void;
  today?: () => void;
}) {
  return (
    <div className="rv-heading">
      <button id="weekly-reflection-back" onClick={back} aria-label="뒤로 가기">
        <ArrowLeft size={20} />
      </button>
      <h1>{title}</h1>
      {today ? (
        <button
          className="hd-return"
          aria-label="이번 주로 돌아가기"
          onClick={today}
        >
          <RotateCcw size={14} />
          이번 주
        </button>
      ) : (
        <span />
      )}
    </div>
  );
}

function Period({
  start,
  current,
  change,
}: {
  start: string;
  current: string;
  change: (s: string) => void;
}) {
  return (
    <div className="rv-period">
      <button
        aria-label="이전 주"
        disabled={start <= shift(current, -728)}
        onClick={() => change(shift(start, -7))}
      >
        <ChevronLeft size={18} />
      </button>
      <b>
        {start === current
          ? "이번 주"
          : start === shift(current, -7)
            ? "지난주"
            : start.slice(0, 4) + "년"}
      </b>
      <small>
        {shortDate(start)} – {shortDate(shift(start, 6))}
      </small>
      <button
        aria-label="다음 주"
        disabled={start >= current}
        onClick={() => change(shift(start, 7))}
      >
        <ChevronRight size={18} />
      </button>
      {start < shift(current, -7) && (
        <button onClick={() => change(current)}>이번 주</button>
      )}
    </div>
  );
}

export function HabitReview(props: Props) {
  const { history, book, habits, pins, initial, nav, confirm, context } = props;
  const { today } = context;
  const [selected, select] = useState("");
  const [full, expand] = useState<"daily" | "weekly" | null>(null);
  const [query, search] = useState("");
  const [selectedFilter, filterBy] = useState("전체");
  const [detail, inspect] = useState<{ item: Item; day: string } | null>(() =>
    initial ? { item: initial, day: initial.day } : null,
  );
  const [editing, edit] = useState(false);
  const scroll = useRef([0, 0]);
  const current = weekStart(today);
  const [start, change] = useState(current);
  const [compare, setCompare] = useState(!!props.comparison);
  const [pinned, setPinned] = useState(false);
  const memory = useRef(
    new Map<
      string,
      { y: number; filter: string; query: string; pinned: boolean }
    >(),
  );
  const days = dates(start);
  const inWeek = useMemo(() => {
    const map = new Map<string, Habit>();
    for (const d of dates(start))
      if (d <= today) for (const h of history[d] ?? []) map.set(h.id, h);
    if (start === current) for (const h of habits) map.set(h.id, h);
    return [...map.values()];
  }, [history, habits, today, start, current]);
  function period(next: string) {
    if (selectedFilter === "확인할 기록") filterBy("전체");
    select("");
    change(next);
  }
  const picker = <Period start={start} current={current} change={period} />;
  const {
    daily,
    weekly,
    past,
    pending: waiting,
    series,
  } = useMemo(
    () => reviewRows(inWeek, book, today, pins, compare ? current : start),
    [inWeek, book, today, pins, start, compare, current],
  );
  const showPending =
    !compare && waiting.size > 0 && start === shift(current, -7);
  const filter =
    selectedFilter === "확인할 기록" && !showPending ? "전체" : selectedFilter;
  function move(y = 0) {
    requestAnimationFrame(() => {
      document
        .querySelector<HTMLElement>("#weekly-reflection-back")
        ?.focus({ preventScroll: true });
      window.scrollTo(0, y);
    });
  }
  function back() {
    if (detail && !initial) {
      inspect(null);
      move(scroll.current[1]);
    } else if (compare && !props.comparison) {
      setCompare(false);
      move(scroll.current[0]);
    } else if (full) {
      memory.current.set(full + start, {
        y: window.scrollY,
        query,
        filter,
        pinned,
      });
      expand(null);
      move(scroll.current[0]);
    } else props.back();
  }
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !editing &&
        !document.querySelector("dialog[open]")
      )
        back();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  });
  function show(weekly: boolean, only = false) {
    scroll.current[0] = window.scrollY;
    const type = weekly ? "weekly" : "daily";
    const key = only ? shift(current, -7) : start;
    if (only) period(key);
    const saved = only ? undefined : memory.current.get(type + key);
    expand(type);
    filterBy(only ? "확인할 기록" : (saved?.filter ?? "전체"));
    search(saved?.query ?? "");
    setPinned(saved?.pinned ?? false);
    move(saved?.y);
  }
  function open(item: Item, day: string) {
    scroll.current[1] = window.scrollY;
    inspect({ item, day });
    move();
  }
  const focus = selected || (start === current ? today : days[6]);
  function dailyRow(h: Habit) {
    const cells = dailyCells(history, days, h.id, today);
    const value = cells[days.indexOf(selected)];
    const label = selected
      ? value == null
        ? "—"
        : value
          ? "완료"
          : "미완료"
      : tally(cells).label;
    return (
      <button
        className="rv-row"
        key={h.id}
        onClick={() => open({ ...h, weekly: false }, focus)}
        aria-label={h.title + " 상세 " + label}
      >
        <span className="rv-name">
          <span>{h.icon}</span>
          <b>{h.title}</b>
          {pins.includes(h.id) && <Pin size={11} />}
        </span>
        <span className="rv-cells">
          {cells.map((n, i) => (
            <i
              key={i}
              className={
                "rv-dot " +
                (days[i] > today
                  ? "future"
                  : n === null
                    ? "empty"
                    : n
                      ? "done"
                      : "")
              }
              data-selected={days[i] === selected}
            />
          ))}
        </span>
        <b>{label} ›</b>
      </button>
    );
  }
  function weeklyRow(h: (typeof weekly)[number]) {
    const w = h.week;
    if (!compare)
      return (
        <div className="rv-week rv-progress" key={h.id}>
          <button
            className="rv-name"
            aria-label={h.title + " 상세"}
            onClick={() => open(h, focus)}
          >
            <span>{h.icon}</span>
            <b>
              {h.title}
              <small>{ruleLabel(h.rule).split(" · ")[0]}</small>
            </b>
            {pins.includes(h.id) && <Pin size={12} />}
            <strong>
              {w.count} / {w.rule.n}
              {ruleUnit(w.rule)} ›
              <small>{resultLabel(w.rule, reviewStatus(book, w, today))}</small>
            </strong>
          </button>
        </div>
      );
    const cells = series.get(h.id)!;
    const done = cells.filter(success).length,
      unknown = cells.filter(pending).length;
    const label =
      cells.some((w) => w?.status === "exempt") &&
      cells.filter(Boolean).length === 1
        ? "적응 주"
        : !cells.some((w) => w && w.status !== "exempt" && !pending(w))
          ? "—"
          : done + "주 " + (h.rule.mode === "goal" ? "달성" : "준수");
    return (
      <div className="rv-row rv-week" key={h.id}>
        <button
          className="rv-name"
          aria-label={h.title + " 상세"}
          onClick={() =>
            open(
              h,
              past[3].rows.find((w) => w.habit === h.id)?.end ??
                shift(today, -1),
            )
          }
        >
          <span>{h.icon}</span>
          <b>
            {h.title}
            <small>{ruleLabel(h.rule).split(" · ")[0]}</small>
          </b>
          {pins.includes(h.id) && <Pin size={11} />}
        </button>
        <div className="rv-cells">
          {cells.map((w, i) => (
            <button
              key={i}
              disabled={!w}
              onClick={() => w && open(h, w.end)}
              aria-label={
                h.title +
                " " +
                shortDate(past[i].start) +
                " " +
                (w
                  ? resultLabel(w.rule, reviewStatus(book, w, today))
                  : "기록 없음")
              }
            >
              <i
                className={
                  "rv-dot " +
                  (!w || w.status === "exempt"
                    ? "empty"
                    : success(w)
                      ? "done"
                      : pending(w)
                        ? "unknown"
                        : w.rule.mode === "goal" && w.count
                          ? "part"
                          : "")
                }
              >
                {pending(w) ? "?" : ""}
              </i>
            </button>
          ))}
        </div>
        <button onClick={() => open(h, shift(past[3].start, 6))}>
          {label} ›{unknown > 0 && <small>{unknown}주 미확인</small>}
        </button>
      </div>
    );
  }
  function group(wk: boolean) {
    const rows = wk ? weekly : daily;
    const title = wk ? "주간 습관" : "일일 습관";
    const filtered = rows.filter(
      (h) =>
        (!pinned || pins.includes(h.id)) &&
        h.title
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase()) &&
        (filter === "전체" ||
          (filter === "고정" && pins.includes(h.id)) ||
          (filter === "확인할 기록" && waiting.has(h.id)) ||
          ("rule" in h
            ? filter === "목표"
              ? h.rule.mode === "goal"
              : filter === "제한" && h.rule.mode === "limit"
            : h.anytime || filter === TIME_GROUP_LABELS[h.timeGroup])),
    );
    const range = dailyRange(
      history,
      today,
      start,
      new Set((full ? filtered : rows).map((h) => h.id)),
    );
    const shown =
      compare || full
        ? filtered
        : wk
          ? start === shift(current, -7) && weekly.length > 2
            ? weeklyPreview(weekly, waiting)
            : weekly.slice(0, 2)
          : daily.slice(0, 4);
    if (!rows.length && !full) return null;
    return (
      <section aria-label={title}>
        {full || compare ? (
          <>
            {!compare && (
              <Heading title={title + " " + rows.length + "개"} back={back} />
            )}
            {!compare && picker}
            <input
              type="search"
              value={query}
              placeholder="습관 검색"
              aria-label="습관 검색"
              onChange={(e) => search(e.target.value)}
            />
            <div className="rv-filters">
              {[
                "전체",

                ...(wk
                  ? ["목표", "제한", ...(showPending ? ["확인할 기록"] : [])]
                  : Object.values(TIME_GROUP_LABELS)),
              ].map((f) => (
                <button
                  aria-pressed={filter === f}
                  key={f}
                  onClick={() => filterBy(f)}
                >
                  {f}
                </button>
              ))}
              <button
                aria-label="고정한 습관만"
                aria-pressed={pinned}
                onClick={() => setPinned(!pinned)}
              >
                <Pin size={16} />
              </button>
            </div>
          </>
        ) : (
          <div className="rv-label">
            <h2>
              {title} <em>{rows.length}</em>
            </h2>
            {wk && (
              <small>
                {compare
                  ? "최근 4주"
                  : start === current
                    ? "이번 주 진행 상황"
                    : "지난 기록"}
              </small>
            )}
            {rows.length > (wk ? 2 : 4) && !full && !compare && (
              <button aria-label={title + " 전체보기"} onClick={() => show(wk)}>
                전체보기 ›
              </button>
            )}
          </div>
        )}
        {wk && full && showPending && (
          <button className="rv-link" onClick={confirm}>
            지난주 제한 기록 확인하기 · {waiting.size}개
          </button>
        )}
        <div className={"rv-panel" + (full ? " rv-full" : "")}>
          {wk
            ? compare && (
                <div className="rv-row rv-week rv-dates">
                  <span />
                  <div className="rv-cells">
                    {past.map((w) => (
                      <small key={w.start}>{shortDate(w.start)}</small>
                    ))}
                  </div>
                  <small>결과</small>
                </div>
              )
            : !!shown.length && (
                <>
                  <ReviewGraph
                    caption={
                      full && (filter !== "전체" || pinned || query.trim())
                        ? "선택 달성률"
                        : start === current
                          ? "오늘까지 달성률"
                          : "전체 달성률"
                    }
                    range={range}
                    selected={selected}
                    select={select}
                  />
                  {full && (
                    <div className="rv-row rv-sticky">
                      <small>습관</small>
                      <div className="rv-cells">
                        {days.map((d) => (
                          <small key={d}>
                            {weekday(d)}
                            <br />
                            {Number(d.slice(-2))}
                          </small>
                        ))}
                      </div>
                      <small>결과</small>
                    </div>
                  )}
                </>
              )}
          {shown.map((h) => ("rule" in h ? weeklyRow(h) : dailyRow(h)))}
          {!shown.length && (
            <p>
              {pinned && !pins.length
                ? "습관 상세에서 상단에 고정해 보세요."
                : !rows.length
                  ? "이 주에는 기록이 없어요."
                  : query
                    ? "검색 결과가 없어요."
                    : "조건에 맞는 습관이 없어요."}
              <button
                className="rv-link"
                onClick={() => {
                  search("");
                  filterBy("전체");
                  setPinned(false);
                }}
              >
                검색·필터 초기화
              </button>
            </p>
          )}
        </div>
      </section>
    );
  }
  return (
    <div className="weekly-reflection rv">
      {detail ? (
        <Inspection
          {...props}
          item={detail.item}
          startDay={detail.day}
          editing={editing}
          edit={edit}
          back={back}
        />
      ) : (
        <>
          {compare ? (
            props.comparison ? (
              nav
            ) : (
              <Heading title="최근 4주 비교" back={back} />
            )
          ) : (
            !full && (
              <>
                {nav}
                {picker}
              </>
            )
          )}
          {!compare && full !== "weekly" && group(false)}
          {full !== "daily" && group(true)}
          {!full &&
            !compare &&
            waiting.size > 0 &&
            (start === current || start === shift(current, -7)) && (
              <button
                className="rv-link rv-chip"
                onClick={() => show(true, true)}
              >
                지난주 제한 기록 확인 · {waiting.size}개 ›
              </button>
            )}
          {!full && !compare && weekly.length > 0 && (
            <button
              className="rv-link"
              onClick={() => {
                scroll.current[0] = window.scrollY;
                search("");
                filterBy("전체");
                setPinned(false);
                setCompare(true);
                move();
              }}
            >
              최근 4주 비교 ›
            </button>
          )}
          {!daily.length && !weekly.length && !full ? (
            <p>
              {start === current
                ? "홈에서 습관을 추가하면 이곳에 기록이 쌓여요."
                : "이 주에는 기록이 없어요."}
            </p>
          ) : (
            <div className="rv-key">
              <span>
                <i className="rv-dot done" /> 완료
              </span>
              <span>
                <i className="rv-dot" /> 미완료
              </span>
              <span>
                <i className="rv-dot empty" /> 미기록·예정 없음
              </span>
              {start === current && !compare && <span>— 예정</span>}
              {compare && (
                <>
                  <span>
                    <i className="rv-dot part" /> 일부
                  </span>
                  <span>
                    <i className="rv-dot unknown">?</i> 미확인
                  </span>
                </>
              )}
            </div>
          )}
        </>
      )}
      <StarlitClosingFooter kind="reflection" />
    </div>
  );
}

type HomeHistory = Pick<Props, "context" | "history" | "book" | "pin" | "pins">;
function Inspection({
  calendar,
  item,
  startDay,
  editing,
  edit,
  context,
  history,
  book,
  pins,
  pin,
  confirm,
  settings,
  habits,
  back,
}: HomeHistory &
  Partial<
    Pick<Props, "back" | "settings" | "confirm" | "calendar" | "habits">
  > & {
    item: Item;
    startDay: string;
    editing: boolean;
    edit: (v: boolean) => void;
  }) {
  const { today } = context;
  const { id, weekly } = item;
  const current = weekStart(today);
  const [day, select] = useState(startDay);
  const [feedback, setFeedback] = useState<RecordFeedback>();
  const start = weekStart(day);
  const week = weekly ? book.week(id, start, today) : undefined;
  const status = week && reviewStatus(book, week, today);
  const definition = weekly ? book.definition(id, today) : undefined;
  const daily = weekly
    ? undefined
    : ((day === today ? habits?.find((h) => h.id === id) : undefined) ??
      history[day]?.find((h) => h.id === id));
  const row = weekly ? book.daily(id, day) : undefined;
  const active = weekly
    ? !!week && !!row && !definition?.archived
    : !!daily && isScheduled(daily, day);
  const allowed = editable(day, today) && active;
  const pinned = pins.includes(id);
  // A historical entry can outlive the habit the settings editor needs.
  const schedule = weekly ? undefined : habits?.find((h) => h.id === id);
  const canConfigure = weekly
    ? !!definition && !definition.archived
    : !!schedule;
  return (
    <>
      {back && (
        <div className="hd-header">
          <Heading
            title="습관 상세"
            back={back}
            today={start !== current ? () => select(today) : undefined}
          />
        </div>
      )}
      <HabitDetail
        source={{ item, book, history, today, schedule }}
        title={definition?.settings.title ?? schedule?.title ?? item.title}
        description={
          weekly
            ? week
              ? ruleLabel(week.rule, week.settings.title)
              : "주간 습관"
            : schedule && formatReflectionSchedule(schedule)
        }
        day={day}
        select={(next) => {
          setFeedback(undefined);
          select(next);
        }}
        feedback={feedback}
        haptic={context.haptic}
        pinned={pinned}
        pin={() => pin(id)}
        settings={canConfigure && settings ? () => settings(item) : undefined}
        calendar={calendar ? () => calendar(item, day) : undefined}
        memo={row?.memo || daily?.memo}
        active={active}
        allowed={allowed}
        edit={() => {
          setFeedback(undefined);
          edit(true);
        }}
      />
      {week?.partial && week.phase === "open" && (
        <p>
          주간 평가는 {shortDate(shift(start, 7))}(월) 오전 5시부터 시작해요.
        </p>
      )}

      {status === "pending" && confirm && (
        <button className="rv-link" onClick={confirm}>
          지난주 제한 기록 확인하기 · 화요일 오전 5시 마감
        </button>
      )}
      {editing && (
        <ReviewSheet
          context={context}
          day={day}
          item={
            weekly && week
              ? {
                  ...item,
                  title: week.settings.title,
                  icon: week.settings.icon,
                }
              : daily
                ? { ...item, title: daily.title, icon: daily.icon }
                : item
          }
          summary={describeWeek(
            { item, book, history, today, schedule },
            start,
          )}
          week={week}
          daily={daily}
          close={(result) => {
            setFeedback(result);
            edit(false);
          }}
        />
      )}
    </>
  );
}
