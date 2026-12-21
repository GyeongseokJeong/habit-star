import { useState, useEffect, useMemo, useRef, type ReactNode } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Pin,
  Pencil,
  Lock,
} from "lucide-react";
import {
  dailyCells,
  dailyRange,
  dates,
  reviewRows,
  tally,
  pct,
  weeklyPreview,
  type Item,
} from "@/lib/habits/review";
import { ReviewGraph, shortDate, weekday } from "./review-graph";
import { type EditContext, ReviewSheet } from "./review-sheet";
import { addCalendarDays as shift } from "@/lib/habits/record-day";
import { isScheduled, type History, type Habit } from "@/lib/habits/domain";
import { formatReflectionSchedule } from "@/lib/habits/weekly-reflection";
import { editable } from "@/lib/habits/record-window";
import { weekStart } from "@/lib/habits/weekly-policy";
import { ruleLabel, ruleUnit } from "@/lib/habits/weekly-labels";
import type { WeeklyBook, Week } from "@/lib/habits/weekly";
import { resultLabel } from "./weekly-habits";
import { StarlitClosingFooter } from "./starlit-closing-footer";

type Props = {
  nav: ReactNode;
  context: EditContext;
  history: History;
  book: WeeklyBook;
  habits: Habit[];
  pins: string[];
  pin: (id: string) => void;
  initial?: Item;
  back: () => void;
  confirm: () => void;
  settings: (item: Item) => void;
  calendar: (item: Item, day: string) => void;
};
const success = (w?: Week) =>
  w?.status === "achieved" || w?.status === "confirmed";
const pending = (w?: Week) =>
  w?.status === "pending" || w?.status === "unconfirmed";
function Heading({ title, back }: { title: string; back: () => void }) {
  return (
    <div className="rv-heading">
      <button id="weekly-reflection-back" onClick={back} aria-label="뒤로 가기">
        <ArrowLeft size={20} />
      </button>
      <h1>{title}</h1>
      <span />
    </div>
  );
}

export function HabitReview(props: Props) {
  const { history, book, habits, pins, initial, nav, confirm, context } = props;
  const { today } = context;
  const [selected, select] = useState("");
  const [full, expand] = useState<"daily" | "weekly" | null>(null);
  const [query, search] = useState("");
  const [filter, filterBy] = useState("전체");
  const [detail, inspect] = useState<{ item: Item; day: string } | null>(() =>
    initial ? { item: initial, day: today } : null,
  );
  const [editing, edit] = useState(false);
  const scroll = useRef([0, 0]);
  const range = useMemo(() => dailyRange(history, today), [history, today]);
  const {
    daily,
    weekly,
    past,
    pending: waiting,
    series,
  } = useMemo(
    () => reviewRows(habits, book, today, pins),
    [habits, book, today, pins],
  );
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
    } else if (full) {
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
    expand(weekly ? "weekly" : "daily");
    filterBy(only ? "확인할 기록" : "전체");
    search("");
    move();
  }
  function open(item: Item, day: string) {
    scroll.current[1] = window.scrollY;
    inspect({ item, day });
    move();
  }
  const days = range.columns.map((c) => c.day);
  function dailyRow(h: Habit) {
    const cells = dailyCells(history, days, h.id);
    const { label } = tally(cells);
    return (
      <button
        className="rv-row"
        key={h.id}
        onClick={() => open({ ...h, weekly: false }, selected || days[6])}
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
              className={"rv-dot " + (n === null ? "empty" : n ? "done" : "")}
              data-selected={days[i] === selected}
            />
          ))}
        </span>
        <b>{label} ›</b>
      </button>
    );
  }
  function weeklyRow(h: (typeof weekly)[number]) {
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
                (w ? resultLabel(w.rule, w.status) : "기록 없음")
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
            : filter ===
              (h.anytime
                ? "언제든"
                : { morning: "아침", day: "낮", night: "밤" }[h.timeGroup]))),
    );
    const shown = full
      ? filtered
      : wk
        ? weeklyPreview(weekly, waiting)
        : daily.slice(0, 4);
    if (!rows.length && !full) return null;
    return (
      <section aria-label={title}>
        {full ? (
          <>
            <Heading
              title={title + " " + filtered.length + " / " + rows.length}
              back={back}
            />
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
                "고정",
                ...(wk
                  ? ["목표", "제한", "확인할 기록"]
                  : ["아침", "낮", "밤", "언제든"]),
              ].map((f) => (
                <button
                  aria-pressed={filter === f}
                  key={f}
                  onClick={() => filterBy(f)}
                >
                  {f}
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="rv-label">
            <h2>
              {title} <em>{rows.length}</em>
            </h2>
            <small>
              {wk
                ? "최근 4주"
                : shortDate(days[0]) + " – " + shortDate(days[6])}
            </small>
            {wk && waiting.size > 0 && (
              <button className="rv-chip" onClick={() => show(true, true)}>
                확인할 기록 {waiting.size}
              </button>
            )}
            {rows.length > shown.length && (
              <button aria-label={title + " 전체보기"} onClick={() => show(wk)}>
                전체보기 ›
              </button>
            )}
          </div>
        )}
        {wk && waiting.size > 0 && full && (
          <button className="rv-link" onClick={confirm}>
            지난주 제한 기록 확인하기 · {waiting.size}개
          </button>
        )}
        <div className="rv-panel">
          {wk ? (
            <div className="rv-row rv-week rv-dates">
              <span />
              <div className="rv-cells">
                {past.map((w) => (
                  <small key={w.start}>{shortDate(w.start)}</small>
                ))}
              </div>
              <small>결과</small>
            </div>
          ) : (
            <ReviewGraph range={range} selected={selected} select={select} />
          )}
          {shown.map((h) => ("rule" in h ? weeklyRow(h) : dailyRow(h)))}
          {!shown.length && <p>조건에 맞는 습관이 없어요.</p>}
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
          {!full && nav}
          {full !== "weekly" && group(false)}
          {full !== "daily" && group(true)}
          {!daily.length && !weekly.length ? (
            <p>홈에서 습관을 추가하면 이곳에 기록이 쌓여요.</p>
          ) : (
            <div className="rv-key">
              <i className="rv-dot done" />
              달성 <i className="rv-dot" />
              미달성 <i className="rv-dot empty" />
              집계 제외
              {weekly.length > 0 && (
                <>
                  <i className="rv-dot part" />
                  일부 <i className="rv-dot unknown">?</i>미확인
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

export type HomeHistory = Pick<
  Props,
  "context" | "history" | "book" | "pin" | "pins"
>;
export function HomeInsight({
  item,
  children,
  ...data
}: HomeHistory & { item: Item; children: ReactNode }) {
  const [editing, edit] = useState(false);
  return (
    <Inspection
      {...data}
      item={item}
      startDay={data.context.today}
      editing={editing}
      edit={edit}
      inline={children}
    />
  );
}
function Inspection({
  inline,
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
  back,
}: HomeHistory &
  Partial<Pick<Props, "back" | "settings" | "confirm" | "calendar">> & {
    inline?: ReactNode;
    item: Item;
    startDay: string;
    editing: boolean;
    edit: (v: boolean) => void;
  }) {
  const { today } = context;
  const { id, weekly } = item;
  const current = weekStart(today);
  const [day, select] = useState(startDay);
  // Hold the comparison window to the entry point even after paging.
  const last = weekStart(startDay) === current ? current : shift(current, -7);
  const [end, setEnd] = useState(last);
  const start = weekStart(day);
  const week = weekly ? book.week(id, start, today) : undefined;
  const days = dates(start);
  const daily = weekly ? undefined : history[day]?.find((h) => h.id === id);
  const row = weekly ? book.daily(id, day) : undefined;
  const active = weekly
    ? !!week && !!row && !book.definition(id, today)?.archived
    : !!daily && isScheduled(daily, day);
  const allowed = editable(day, today) && active;
  const pinned = pins.includes(id);
  const stats = tally(dailyCells(history, days, id));
  const columns = [-3, -2, -1, 0].map((i) => {
    const date = shift(end, i * 7);
    const w = weekly ? book.week(id, date, today) : undefined;
    const t = tally(
      dailyCells(
        history,
        dates(date).filter((d) => d <= today),
        id,
      ),
    );
    const height = weekly
      ? !w
        ? 0
        : w.rule.mode === "limit"
          ? success(w)
            ? 100
            : 0
          : Math.min(100, (w.count * 100) / w.rule.n)
      : t.total
        ? (t.done * 100) / t.total
        : 0;
    return {
      date,
      height,
      week: w,
      tally: t,
      label: weekly
        ? w
          ? w.rule.mode === "limit"
            ? resultLabel(w.rule, w.status)
            : w.count + "회"
          : "—"
        : t.total
          ? t.done + "일"
          : "—",
    };
  });
  const finished = columns.flatMap((c) =>
    c.week && c.date < current && c.week.status !== "exempt" ? [c.week] : [],
  );
  const unknown = finished.filter(pending).length;
  const met = finished.filter(success).length;
  const aggregate = weekly
    ? [
        finished.length > unknown
          ? met +
            "주 " +
            (finished.every((w) => w.rule.mode === "limit")
              ? "준수"
              : finished.every((w) => w.rule.mode === "goal")
                ? "달성"
                : "달성·준수")
          : "",
        unknown ? unknown + "주 미확인" : "",
        end === current ? "이번 주 진행 중" : "",
      ]
        .filter(Boolean)
        .join(" · ") || "평가할 기록이 없어요"
    : "4주 달성률 " +
      pct(
        columns.reduce((n, c) => n + c.tally.done, 0),
        columns.reduce((n, c) => n + c.tally.total, 0),
      );
  function jump(date: string) {
    select(date === current ? today : shift(date, 6));
  }
  function page(n: number) {
    const next = shift(end, n * 7);
    setEnd(next);
    jump(next);
  }
  const schedule = history[today]?.find((h) => h.id === id);
  return (
    <>
      {back && <Heading title="습관 상세" back={back} />}
      <div className="rv">
        {!inline && (
          <>
            <div className="rv-item">
              <span>{item.icon}</span>
              <div>
                <h2>
                  {(weekly
                    ? book.definition(id, today)?.settings.title
                    : schedule?.title) ?? item.title}
                </h2>
                <small>
                  {weekly
                    ? week
                      ? ruleLabel(week.rule)
                      : "주간 습관"
                    : schedule && formatReflectionSchedule(schedule)}
                </small>
              </div>
              <button
                aria-label={pinned ? "상단 고정 해제" : "상단에 고정"}
                aria-pressed={pinned}
                onClick={() => pin(id)}
              >
                <Pin size={17} fill={pinned ? "currentColor" : "none"} />
              </button>
              <button aria-label="습관 설정" onClick={() => settings?.(item)}>
                <Pencil size={17} />
              </button>
            </div>
          </>
        )}
        <div className="rv-panel">
          <div className="rv-label">
            {inline && (
              <button
                aria-label={pinned ? "상단 고정 해제" : "상단에 고정"}
                aria-pressed={pinned}
                onClick={() => pin(id)}
              >
                <Pin size={16} fill={pinned ? "currentColor" : "none"} />
              </button>
            )}
            <h2>
              {end === current
                ? "이번 주 포함 4주"
                : end === shift(current, -7)
                  ? "최근 4주"
                  : "이전 4주"}
            </h2>
            <button
              aria-label="이전 4주"
              disabled={end <= "0001-03-01"}
              onClick={() => page(-4)}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              aria-label="다음 4주"
              disabled={end >= last}
              onClick={() =>
                page(
                  Math.min(
                    4,
                    Math.round(
                      (Date.parse(last) - Date.parse(end)) / 604800000,
                    ),
                  ),
                )
              }
            >
              <ChevronRight size={18} />
            </button>
          </div>
          <small className="rv-aggregate">{aggregate}</small>
          <div className="rv-bars">
            {columns.map((c) => (
              <button
                key={c.date}
                aria-pressed={start === c.date}
                onClick={() => jump(c.date)}
              >
                <small>{c.label}</small>
                <span className="rv-track">
                  <i style={{ height: c.height + "%" }} />
                </span>
                <small>{shortDate(c.date)}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="rv-label">
          <h2>
            {start === current
              ? "이번 주"
              : start === shift(current, -7)
                ? "지난주"
                : "선택한 주"}
          </h2>
          <small>
            {shortDate(start)} – {shortDate(days[6])}
          </small>
          <b>
            {weekly
              ? week
                ? week.count +
                  ruleUnit(week.rule) +
                  " · " +
                  resultLabel(week.rule, week.status)
                : "—"
              : stats.done + " / " + stats.total + " " + stats.label}
          </b>
        </div>
        <div className="rv-panel">
          <div className="rv-days">
            {days.map((d) => {
              const n = weekly
                ? book.daily(id, d)?.count
                : dailyCells(history, [d], id)[0];
              return (
                <button
                  key={d}
                  disabled={d > today}
                  data-done={!!n}
                  aria-pressed={day === d}
                  onClick={() => select(d)}
                  aria-label={shortDate(d) + " 기록 보기"}
                >
                  {weekday(d)}
                  <b>{+d.slice(-2)}</b>
                  <small>
                    {n == null || d > today
                      ? "—"
                      : weekly
                        ? n + "회"
                        : n
                          ? "완료"
                          : "미완료"}
                  </small>
                </button>
              );
            })}
          </div>
          {!(inline && day === today) && (
            <>
              {(row?.memo || daily?.memo) && <p>{row?.memo || daily?.memo}</p>}
              {allowed ? (
                <button className="rv-link" onClick={() => edit(true)}>
                  <Pencil size={15} />
                  {+day.slice(-2)}일 기록 수정
                </button>
              ) : (
                <p>
                  <Lock size={13} />{" "}
                  {active
                    ? "수정 기간이 지났어요"
                    : "이날은 예정된 기록이 없어요"}
                </p>
              )}
            </>
          )}
        </div>
      </div>
      {day === today && inline}
      {allowed && !(inline && day === today) && (
        <p>
          {day === today ? "오늘" : "어제"} 기록 · {shortDate(shift(day, 2))}{" "}
          오전 5시 마감
        </p>
      )}
      {week?.partial && week.phase === "open" && (
        <p>
          첫 주는 기록만 남겨요. {shortDate(shift(start, 7))}(월) 오전 5시부터
          평가해요.
        </p>
      )}
      {week?.status === "exempt" && <p>첫 주는 기록만 남겨요.</p>}
      {week?.status === "pending" && (
        <button className="rv-link" onClick={confirm}>
          지난주 제한 기록 확인하기 · 화요일 오전 5시 마감
        </button>
      )}
      {calendar && (
        <button className="rv-link" onClick={() => calendar(item, day)}>
          달력에서 보기
        </button>
      )}
      {editing && (
        <ReviewSheet
          context={context}
          day={day}
          item={item}
          week={week}
          daily={daily}
          close={() => edit(false)}
        />
      )}
    </>
  );
}
