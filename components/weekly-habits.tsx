"use client";
import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { visibleInRoutine } from "@/lib/habits/time-tab";
import { ruleLabel, ruleUnit, limitActivity } from "@/lib/habits/weekly-labels";
import type { Notify } from "./home-notice";
import { CompletedGroup } from "./completed-group";
import { CheckSparkles, playCheckSparkles } from "./check-sparkles";
import { ChartColumn, Check, ChevronRight, CircleAlert, Pencil, Plus } from "lucide-react";
import { addCalendarDays as shift } from "@/lib/habits/record-day";
import {
  weekStart,
  exceedsWeeklyGoal,
  weeklyBonus,
  weeklyResult,
} from "@/lib/habits/weekly-policy";
import {
  type WeeklyBook,
  type WeeklyCommand,
  type Week,
  type Settings,
} from "@/lib/habits/weekly";

export type WeeklyPage =
  | { type: "overview" }
  | { type: "review"; beforeBonus?: number; week?: string }
  | { type: "confirm" }
  | { type: "detail"; habit: string; date: string };
type Actions = {
  today: string;
  book: WeeklyBook;
  open: (page: WeeklyPage | null) => void;
  save: (cmd: WeeklyCommand) => Promise<void>;
};
export const dateLabel = (day: string) => day.slice(5).replace("-", ".");
const statusLabel = {
  achieved: "목표 달성",
  progress: "진행 중",
  within: "한도 이내",
  atLimit: "한도 도달",
  missed: "미달",
  exempt: "적응 주",
  over: "초과",
  pending: "확인 전",
  confirmed: "확인 완료",
  unconfirmed: "미확인",
};
const errorLabel = (e: unknown) =>
  e instanceof Error && e.message === "weekly_goal_reached"
    ? "이번 주 목표를 이미 채웠어요."
    : e instanceof Error && e.message === "day_changed"
    ? "기록일이 바뀌었어요. 다시 열어 주세요."
    : "기록을 저장하지 못했어요. 최신 기록을 확인해 주세요.";

export function resultLabel(rule: Week["rule"], status: Week["status"]) {
  return status === "atLimit" && rule.n === 0 ? "유지 중" : statusLabel[status];
}

function homeWeekStatus(w: Week) {
  if (w.rule.mode === "goal")
    return w.status === "progress"
      ? `${w.rule.n - w.count}회 남음`
      : statusLabel[w.status];
  if (w.status === "over") return `${w.count - w.rule.n}${ruleUnit(w.rule)} 초과`;
  return w.status === "within" ? `최대 ${w.rule.n}${ruleUnit(w.rule)}` : resultLabel(w.rule, w.status);
}

export function WeeklySection({
  today,
  book,
  open,
  save,
  group,
  compact,
  notify,
  returnFocus,
}: Actions & { group: string; compact: boolean; notify: Notify; returnFocus: Ref<(habit: string) => void> }) {
  const descriptionPrefix = useId();
  const start = weekStart(today);
  const weeks = book
    .weeks(start, today)
    .filter((w) => visibleInRoutine(w.settings, group))
    .sort((a,b) => Number(!!a.settings.anytime) - Number(!!b.settings.anytime));
  const previous = book.weeks(shift(start, -7), today);
  const pending = previous.filter(
    (w) => w.status === "pending" && !book.definition(w.habit, today)?.archived,
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const guard = useRef(new Map<string, number>());
  const [held, setHeld] = useState<Set<string>>(() => new Set());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const focusAfterMove = useRef<HTMLButtonElement | null>(null);
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    const active = timers.current;
    return () => active.forEach(clearTimeout);
  }, []);
  function release(habit: string) {
    clearTimeout(timers.current.get(habit));
    timers.current.delete(habit);
    setHeld(previous => {
      const next = new Set(previous);
      next.delete(habit);
      return next;
    });
  }
  // Today is derived from the stored daily facts. Only visual reordering
  // waits for the check feedback. Counts, corrections and undo stay live.
  const activeRows: Week[] = [];
  const completedRows: Week[] = [];
  const achievedRows: Week[] = [];
  for (const w of weeks) {
    if (w.rule.mode === "limit" || held.has(w.habit)) activeRows.push(w);
    else if (w.status === "achieved") achievedRows.push(w);
    else if (w.rule.once && book.daily(w.habit, today)?.count) completedRows.push(w);
    else activeRows.push(w);
  }
  function movedTarget(habit: string, attribute: "data-home-record" | "data-weekly-detail") {
    const root = section.current;
    const toggle = achievedRows.some(w => w.habit === habit) ? ".wh-achieved-toggle"
      : completedRows.some(w => w.habit === habit) ? ".wh-today-toggle" : null;
    return root?.querySelector<HTMLButtonElement>(`[${attribute}="${CSS.escape(habit)}"]`) ??
      (toggle && root?.querySelector<HTMLButtonElement>(toggle)) ??
      root?.querySelector<HTMLButtonElement>(".wh-heading button");
  }
  // The modal outlives its original button when a correction changes groups.
  // Resolve the destination against the latest committed rows on close.
  useImperativeHandle(returnFocus, () => habit => movedTarget(habit, "data-weekly-detail")?.focus());
  useLayoutEffect(() => {
    const before = focusAfterMove.current;
    if (!before || before.isConnected) return;
    focusAfterMove.current = null;
    if (document.activeElement !== document.body) return;
    const detail = before.dataset.weeklyDetail;
    if (detail) movedTarget(detail, "data-weekly-detail")?.focus();
    else if (before.dataset.homeRecord) movedTarget(before.dataset.homeRecord, "data-home-record")?.focus();
  });
  const latest = useRef(book);
  latest.current = book;
  // A one-tap removal can be reversed without re-applying an old rating
  // over a subsequent edit, correction or sync.
  const removed = useRef(
    new Map<string, { revision: string; rating: number }>(),
  );
  async function add(habit: string, id: string, reverse = false) {
    const prev = removed.current.get(habit);
    const row = latest.current.daily(habit, today);
    const adjacent =
      row &&
      prev &&
      !row.count &&
      row.revision.slice(0, row.revision.lastIndexOf(".")) === prev.revision;
    if (!adjacent && reverse) throw Error("weekly_stale");
    await save({
      type: "add",
      habit,
      day: today,
      id,
      restore: adjacent
        ? { revision: row.revision, rating: prev.rating }
        : undefined,
    });
    removed.current.delete(habit);
  }
  async function record(w: Week, button: HTMLButtonElement) {
    const habit = w.habit;
    if (busy || performance.now() < (guard.current.get(habit) ?? 0)) return;
    guard.current.set(habit, performance.now() + 350);
    const row = book.daily(habit, today);
    const target = w.rule.once && row?.active.at(-1);
    const id = crypto.randomUUID();
    const reachesGoal = w.rule.mode === "goal" && w.count + 1 >= w.rule.n;
    const moves = w.rule.mode === "goal" && (w.rule.once || reachesGoal);
    if (!target && w.status === "achieved") return;
    if (moves) {
      clearTimeout(timers.current.get(habit));
      if (!target) setHeld(previous => new Set(previous).add(habit));
    }
    setBusy(true);
    setError("");
    try {
      if (target && row) {
        await save({ type: "undo", habit, day: today, target });
        if (moves) release(habit);
        removed.current.set(habit, {
          revision: row.revision,
          rating: row.rating,
        });
        notify(w.settings.title + " · 오늘 기록 취소", () => add(habit, id, true), habit);
      } else {
        await add(habit, id);
        if (moves) {
          timers.current.set(habit, setTimeout(() => release(habit), 900));
          playCheckSparkles(button);
        }
        const activity = w.rule.mode === "limit" ? limitActivity(w.settings.title) : "";
        const message = reachesGoal ? " · 이번 주 달성" : moves ? " · 오늘 실천" : activity ? " · " + activity + " 기록" : " · 1회 기록";
        notify(w.settings.title + message, async () => {
          const current = latest.current.daily(habit, today);
          if (!current?.active.includes(id)) throw Error("weekly_stale");
          await save({ type: "undo", habit, day: today, target: id });
          if (w.rule.once)
            removed.current.set(habit, {
              revision: current.revision,
              rating: current.rating,
            });
        }, habit);
      }
    } catch (e) {
      if (moves) release(habit);
      setError(errorLabel(e));
    } finally {
      setBusy(false);
    }
  }
  function renderRow(w: Week) {
    const { habit, settings, rule } = w;
    const goal = rule.mode === "goal";
    const daily = book.daily(habit, today)?.count ?? 0;
    const achieved = w.status === "achieved";
    const readOnly = achieved && (!rule.once || !daily);
    const checked = achieved || (rule.once && daily > 0);
    const activity = goal ? "" : limitActivity(settings.title);
    const state = homeWeekStatus(w);
    const firstWeek = !goal && w.partial ? "첫 주는 기록만" : "";
    const summary = [state, firstWeek].filter(Boolean).join(", ");
    const statusId = descriptionPrefix + "-" + habit;
    const label = readOnly ? "목표 달성" : checked ? "오늘 기록 취소" : goal ? (rule.once ? "실천하기" : "1회 추가") :
      activity ? activity + (rule.once ? "한 날 기록" : " 1회 기록") : "1회 기록";
    return (
      <article key={habit} className={"wh-card wh-row" + (goal && checked ? " is-completed" : "")} data-mode={rule.mode}
        data-status={rule.n === 0 && !w.count ? "within" : w.status}
        onFocus={event => {
          // Shift+Tab can move to the detail button during the feedback delay.
          if (event.target instanceof HTMLButtonElement) focusAfterMove.current = event.target;
        }}
        onBlur={event => { if (event.relatedTarget) focusAfterMove.current = null; }}>
        <button type="button" className="wh-name" data-weekly-detail={habit}
          aria-label={`${settings.title}, ${ruleLabel(rule)}, 현재 ${w.count}${ruleUnit(rule)}, ${summary}, 오늘 ${daily}회, 날짜별 기록 보기`}
          onClick={() => open({ type: "detail", habit, date: today })}>
          <span className="wh-icon" aria-hidden="true">{settings.icon}</span>
          <span className="wh-info">
            <span className="wh-title">
              <strong>{settings.title}</strong>
              {!goal && <span className="wh-badge">{rule.n === 0 ? "0" + ruleUnit(rule) + " 제한" : "제한"}</span>}
            </span>
            <small className="wh-count">
              <span><b>{w.count}</b>{goal ? ` / ${rule.n}회` : ruleUnit(rule) + " 기록"}</span>
              <em>
                {w.status === "over" && <CircleAlert size={13} aria-hidden="true" />}
                {state}
              </em>
              {firstWeek && <span>{firstWeek}</span>}
              {!rule.once && daily > 0 && <span>오늘 {daily}회</span>}
            </small>
            {goal && !compact && w.count < rule.n && rule.n <= 7 && (
              <progress className={rule.n > 1 ? "segmented-goal" : undefined}
                style={{ "--segments": rule.n } as React.CSSProperties}
                value={w.count} max={rule.n} aria-label={settings.title + " 주간 목표 진행률"} />
            )}
            {w.next && <small>다음 주부터 {ruleLabel(w.next.rule)}</small>}
          </span>
        </button>
        <span hidden id={statusId}>{ruleLabel(rule, settings.title)}, 현재 {w.count}{ruleUnit(rule)}, {summary}, 오늘 {daily}회</span>
        {readOnly && !held.has(habit) ? (
          <span className="wh-check wh-finished" aria-hidden="true"><span><Check size={16} strokeWidth={2.7} /></span></span>
        ) : <button type="button" className={"wh-action " + (goal ? "wh-check" : "wh-log")}
          data-home-record={habit} aria-describedby={statusId} aria-pressed={rule.once ? checked : undefined}
          aria-disabled={busy || readOnly} aria-label={settings.title + (activity && !checked ? ", " : " ") + label}
          onClick={event => {
            if (!readOnly && event.detail <= 1) void record(w, event.currentTarget);
          }}>
          {goal && <CheckSparkles />}
          {goal ? (
            <span aria-hidden="true">
              {checked ? <Check size={16} strokeWidth={2.7} /> : !rule.once && <Plus size={16} />}
            </span>
          ) : checked ? "기록 취소" : activity ? activity + " 기록" : rule.once ? "기록" : "+1회 기록"}
        </button>}
      </article>
    );
  }
  if (!weeks.length && (!pending.length || group !== "all")) return null;
  return (
    <section
      ref={section}
      id="weekly-habits"
      aria-label="이번 주 습관"
      className={"wh-section" + (compact ? " compact" : "")}
    >
      <div className="wh-row wh-heading">
        <h2>
          이번 주{" "}
          <small>
            {dateLabel(start)} – {dateLabel(shift(start, 6))}
          </small>
        </h2>
        <button type="button" className="home-icon-action" aria-label="이번 주 현황" title="이번 주 현황"
          onClick={() => open({ type: weeks.length ? "overview" : "review" })}>
          <ChartColumn size={20} aria-hidden="true" />
        </button>
      </div>
      {activeRows.map(renderRow)}
      {completedRows.length > 0 && (
        <CompletedGroup key={`today-${group}-${compact}`} kind="today" compact={compact}
          items={completedRows} renderItem={renderRow} />
      )}
      {achievedRows.length > 0 && (
        <CompletedGroup key={`achieved-${group}-${compact}`} kind="achieved" compact={compact}
          items={achievedRows} renderItem={renderRow} />
      )}
      {group === "all" && pending.length > 0 && (
        <button className="wh-call" onClick={() => open({ type: "confirm" })}>
          ✧　지난주 기록 {pending.length}개 확인하기 <ChevronRight size={16} />
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function WeeklyReview({
  today,
  book,
  open,
  beforeBonus,
  week, onCalendar,
}: Pick<Actions, "today" | "book" | "open"> & { beforeBonus?: number; week?: string; onCalendar?:(choice:import("@/lib/habits/calendar-summary").CalendarChoice)=>void }) {
  const starts = [4, 3, 2, 1].map((n) => shift(weekStart(today), -7 * n));
  const last = book.weeks(starts[3], today);
  const bonus = weeklyBonus(book.validIds(starts[3], today));
  const delta = week === starts[3] && beforeBonus !== undefined ? bonus - beforeBonus : undefined;
  const pending = last.filter(
    (w) => w.status === "pending" && !book.definition(w.habit, today)?.archived,
  );
  return (
    <div className="wh-panel">
      <div className="wh-summary">
        <small>
          지난주　{dateLabel(starts[3])} – {dateLabel(shift(starts[3], 6))}
        </small>
        <h3>
          {last.filter((w) => w.eligible || w.status === "achieved").length}개 달성 · {pending.length}개
          확인 전
        </h3>
        <p>제한 습관 별빛 +{bonus}점</p>
        {delta !== undefined && (
          <p role="status">
            {delta ? "이번 변경으로 별빛 " + (delta > 0 ? "+" : "") + delta + "점" : "별빛 변동 없음"}
            {bonus === 3 && " · 주간 최대 3점"}
          </p>
        )}
        {!!pending.length && (
          <button className="secondary full" onClick={() => open({ type: "confirm" })}>
            지난주 기록 확인하기
          </button>
        )}
      </div>
      <h3>최근 4주</h3>
      {!last.length && !starts.some((s) => book.weeks(s, today).length) && (
        <p>이번 주가 끝나면 첫 기록을 볼 수 있어요.</p>
      )}
      {[...book.definitions.keys()].map((habit) => {
        const series = starts.map((s) => book.week(habit, s, today));
        const latest = series.filter(Boolean).at(-1);
        if (!latest) return null;
        let streak = 0;
        for (const w of [...series].reverse()) {
          if (w?.status === "achieved" || w?.eligible) streak++;
          else break;
        }
        return (
          <article className="wh-card" key={habit}>
            <strong>
              {latest.settings.icon}　{latest.settings.title}
            </strong>
            <div className="wh-series">
              {series.map((w, i) => (
                <button
                  key={starts[i]}
                  disabled={!w}
                  data-status={w?.status}
                  title={w && ruleLabel(w.rule)}
                  onClick={() => w && open({ type: "detail", habit, date: w.start })}
                >
                  {dateLabel(starts[i])}
                  <b>{w ? w.count + ruleUnit(w.rule) : "—"}</b>
                  {w && (
                    <>
                      <small>{statusLabel[w.status]}</small>
                      <small>
                        {w.rule.n}{ruleUnit(w.rule)} {w.rule.mode === "goal" ? "이상" : w.rule.n === 0 ? "" : "이하"}
                      </small>
                    </>
                  )}
                </button>
              ))}
            </div>
            <small>
              4주 누적 {series.reduce((n, w) => n + (w?.count ?? 0), 0)}{series.every(w => !w || ruleUnit(w.rule) === "일") ? "일" : "회"}
              {streak > 0 && " · " + streak + "주 연속 달성"}
            </small>
            {onCalendar&&<button className="text-button full" onClick={()=>onCalendar({id:habit,title:latest.settings.title,icon:latest.settings.icon,kind:latest.rule.mode})}>달력에서 보기 ›</button>}
          </article>
        );
      })}
    </div>
  );
}

export function WeeklyConfirmation({ today, book, open, save, ready }: Actions & { ready: boolean }) {
  const start = shift(weekStart(today), -7);
  const list = book
    .weeks(start, today)
    .filter(
      (w) =>
        w.rule.mode === "limit" && w.status !== "exempt" && !book.definition(w.habit, today)?.archived,
    );
  const [selected, setSelected] = useState(new Map<string, string>());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const choices = list.filter((w) => w.status === "pending" && selected.get(w.habit) === w.proof);
  const valid = book.validIds(start, today);
  const delta = weeklyBonus([...valid, ...choices.map((w) => w.habit)]) - weeklyBonus(valid);
  return (
    <div className="wh-panel">
      <strong>
        {dateLabel(start)} – {dateLabel(shift(start, 6))}
      </strong>
      <h3>지난주 횟수가 맞나요?</h3>
      <small>선택한 기록만 확인해요. 별빛은 한 주에 최대 3점이에요.</small>
      <p>{dateLabel(shift(start, 14))} 월요일 오전 5시 전까지 수정하고 다시 확인할 수 있어요.</p>
      {!ready && <p role="alert">동기화가 끝나면 확인할 수 있어요.</p>}
      {list.map((w) => (
        <article className="wh-card" key={w.habit}>
          <div className="wh-row">
            <strong>
              {w.settings.icon} {w.settings.title}
            </strong>
            <button onClick={() => open({ type: "detail", habit: w.habit, date: w.start })}>
              <Pencil size={14} /> 수정
            </button>
          </div>
          <small>{ruleLabel(w.rule)}</small>
          {w.status === "pending" ? (
            <label>
              <input
                type="checkbox"
                checked={choices.includes(w)}
                disabled={!ready || busy}
                onChange={(e) => {
                  const next = new Map(selected);
                  if (e.target.checked) next.set(w.habit, w.proof);
                  else next.delete(w.habit);
                  setSelected(next);
                }}
              />
              {w.count}{ruleUnit(w.rule)}{w.count ? (w.rule.once ? "이 맞아요" : "가 맞아요") : "로 확인"}
            </label>
          ) : (
            <p>
              {w.count}{ruleUnit(w.rule)} · {statusLabel[w.status]}
            </p>
          )}
        </article>
      ))}
      {choices.length > 0 && (
        <p role="status">
          선택한 {choices.length}개 확인 · 별빛 +{delta}점
          {delta < choices.length && " (주 최대 3점, 달성은 모두 인정)"}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <button
        className="primary full"
        disabled={!ready || !choices.length || busy}
        onClick={async () => {
          setBusy(true);
          try {
            await save({
              type: "confirm",
              week: start,
              selected: choices.map(({ habit, proof }) => ({ habit, proof })),
            });
            open({ type: "review", beforeBonus: weeklyBonus(valid), week: start });
          } catch (e) {
            setError(errorLabel(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        선택한 기록 확인하기
      </button>
      <button className="text-button full" onClick={() => open(null)}>
        나중에 확인
      </button>
    </div>
  );
}

export function WeeklyDetail({
  today,
  book,
  open,
  save,
  habit,
  date,
  edit,
  guard,
}: Actions & {
  habit: string;
  date: string;
  edit: (s: Settings) => void;
  guard: (dirty: boolean) => void;
}) {
  const start = weekStart(date);
  const current = weekStart(today);
  const week = book.week(habit, start, today);
  const latest = book.definition(habit, today);
  const [row] = useState(() => book.daily(habit, date));
  const [count, setCount] = useState(row?.count ?? 0);
  const [memo, setMemo] = useState(row?.memo ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = !!row && (count !== row.count || memo !== row.memo);
  useEffect(() => {
    guard(dirty);
    return () => guard(false);
  }, [guard, dirty]);
  if (!week) return <p>이 주에는 기록할 습관이 없어요.</p>;
  const locked = start < shift(current, -7) || latest?.archived || date > today || !row;
  const activity = week.rule.mode === "limit" ? limitActivity(week.settings.title) : "";
  const total = week.count + count - (row?.count ?? 0);
  const increase = count - (row?.count ?? 0);
  const overGoal = exceedsWeeklyGoal(week.rule, week.count, increase);
  // A legacy total may exceed the new cap. Let the user revert an unsaved
  // reduction, without introducing any new over-target practices.
  const cannotAdd = increase >= 0 && exceedsWeeklyGoal(week.rule, total, 1);
  const preview = weeklyResult({
    ...week.rule,
    count: total,
    phase: week.phase,
    confirmed: !!week.eligible && count === row?.count,
  });
  const valid = book.validIds(start, today);
  const loss = weeklyBonus(valid) - weeklyBonus(valid.filter((id) => id !== habit));
  return (
    <div className="wh-panel">
      <div className="wh-row">
        <strong>
          {week.settings.icon} {week.settings.title}
        </strong>
        {latest?.rule && !latest.archived && (
          <button onClick={() => edit(latest.settings)}>
            <Pencil size={14} /> 습관 수정
          </button>
        )}
      </div>
      <small>{ruleLabel(week.rule, week.settings.title)}</small>
      {week.partial && week.rule.mode === "limit" && (
        <small>첫 주에는 기록만 해요. {dateLabel(shift(start, 7))}(월) 오전 5시부터 평가해요.</small>
      )}
      <div className="segmented">
        {[shift(current, -7), current].map((s, i) => {
          const other = book.week(habit, s, today);
          return (
            <button
              type="button"
              key={s}
              disabled={!other}
              aria-pressed={start === s}
              className={start === s ? "selected" : ""}
              onClick={() =>
                open({
                  type: "detail",
                  habit,
                  date: i === 1 ? today : (other?.days.find(Boolean)?.day ?? s),
                })
              }
            >
              {i ? "이번 주" : "지난주"}
            </button>
          );
        })}
      </div>
      <div className="wh-row">
        <b>
          {total}{ruleUnit(week.rule)} · {resultLabel(week.rule, preview.status)}
        </b>
        <small>
          {dateLabel(start)} – {dateLabel(week.end)}
        </small>
      </div>
      <div className="wh-dates">
        {week.days.map((d, i) => {
          const key = shift(start, i);
          const amount = date === key ? count : d?.count;
          let dayText = "—";
          if (d && key <= today) {
            dayText = week.rule.once && activity
              ? (amount ? activity + " 기록" : "기록 없음")
              : amount + "회";
          }
          return (
            <button
              key={key}
              type="button"
              aria-pressed={date === key}
              disabled={!d || key > today}
              onClick={() => open({ type: "detail", habit, date: key })}
            >
              <span>
                {dateLabel(key)}　{"월화수목금토일"[i]}
              </span>
              <span>{dayText}</span>
            </button>
          );
        })}
      </div>
      {row && (
        <fieldset disabled={!!locked || busy}>
          <legend>{dateLabel(date)} 기록</legend>
          {week.rule.once ? (
            <label>
              <input
                type="checkbox"
                checked={count > 0}
                disabled={count === 0 && cannotAdd}
                onChange={(e) => setCount(Number(e.target.checked))}
              />
              {activity ? activity + "한 날 기록" : "1회 기록"}
            </label>
          ) : (
            <div className="wh-step">
              <button
                type="button"
                aria-label="1회 빼기"
                disabled={!count}
                onClick={() => setCount(count - 1)}
              >
                −
              </button>
              <b role="status" aria-atomic="true">{count}회</b>
              <button type="button" aria-label="1회 더하기" disabled={cannotAdd} onClick={() => setCount(count + 1)}>
                +
              </button>
            </div>
          )}
          <label className="field">
            메모 (선택)
            <textarea maxLength={500} rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} />
          </label>
        </fieldset>
      )}
      {overGoal && <p role="alert">다른 날짜의 기록을 포함하면 주간 목표를 넘어요.</p>}
      {!!week.eligible && count !== row?.count && (
        <p role="status">횟수를 바꾸면 다시 확인해야 해요. 지난주 별빛 {loss ? "−1점" : "변동 없음"}</p>
      )}
      {error && <p role="alert">{error}</p>}
      {!locked && row && (
        <button
          className="primary full"
          disabled={busy || !dirty || overGoal}
          onClick={async () => {
            setBusy(true);
            try {
              await save({
                type: "edit",
                habit,
                day: date,
                count,
                memo,
                rating: count ? row.rating : 0,
                revision: row.revision,
              });
              guard(false);
              open(
                start < current
                  ? { type: "review", beforeBonus: weeklyBonus(valid), week: start }
                  : null,
              );
            } catch (e) {
              setError(errorLabel(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          수정한 기록 저장
        </button>
      )}
      <button className="text-button full" onClick={() => open({ type: "review" })}>
        주간 돌아보기
      </button>
    </div>
  );
}
