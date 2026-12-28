"use client";
import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { visibleInRoutine } from "@/lib/habits/time-tab";
import { ruleLabel, ruleUnit, limitActivity } from "@/lib/habits/weekly-labels";
import type { Notify } from "./home-notice";
import { CompletedGroup } from "./completed-group";
import { CheckSparkles, playCheckSparkles, stopCheck, completionDelay } from "./check-sparkles";
import { ChartColumn, Check, CircleAlert, Plus } from "lucide-react";
import { addCalendarDays as shift } from "@/lib/habits/record-day";
import {
  weekStart,
} from "@/lib/habits/weekly-policy";
import {
  type WeeklyBook,
  type WeeklyCommand,
  type Week,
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
  pins, inspect,
  today,
  book,
  open,
  save,
  group,
  compact,
  notify,
  returnFocus,
}: Actions & { pins:string[];inspect:(id:string)=>void; group: string; compact: boolean; notify: Notify; returnFocus: Ref<(habit: string) => void> }) {

  const descriptionPrefix = useId();
  const start = weekStart(today);
  const rank=(id:string)=>pins.includes(id)?pins.indexOf(id):pins.length;
  const weeks = book
    .weeks(start, today)
    .filter((w) => visibleInRoutine(w.settings, group))
    .sort((a,b) => rank(a.habit)-rank(b.habit) || Number(!!a.settings.anytime) - Number(!!b.settings.anytime));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const guard = useRef(new Map<string, number>());
  const [held, setHeld] = useState<Set<string>>(() => new Set());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const pointerAction = useRef(false);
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
    // A touch on an early row must not scroll to a distant folded group.
    const options = { preventScroll: pointerAction.current };
    if (detail) movedTarget(detail, "data-weekly-detail")?.focus(options);
    else if (before.dataset.homeRecord) movedTarget(before.dataset.homeRecord, "data-home-record")?.focus(options);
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
        stopCheck(button);
        if (moves) release(habit);
        removed.current.set(habit, {
          revision: row.revision,
          rating: row.rating,
        });
        notify(w.settings.title + " · 오늘 기록 취소", () => add(habit, id, true), habit);
      } else {
        await add(habit, id);
        if (moves) {
          const feedbackMs = playCheckSparkles(button);
          timers.current.set(habit, setTimeout(() => release(habit), completionDelay(feedbackMs)));
        }
        const activity = w.rule.mode === "limit" ? limitActivity(w.settings.title) : "";
        const message = reachesGoal ? " · 이번 주 달성" : moves ? " · 오늘 실천" : activity ? " · " + activity + " 기록" : " · 1회 기록";
        notify(w.settings.title + message, async () => {
          const current = latest.current.daily(habit, today);
          if (!current?.active.includes(id)) throw Error("weekly_stale");
          await save({ type: "undo", habit, day: today, target: id });
          stopCheck(button);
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
        onPointerDownCapture={() => { pointerAction.current = true; }}
        onKeyDownCapture={() => { pointerAction.current = false; }}
        onFocus={event => {
          // Shift+Tab can move to the detail button during the feedback delay.
          if (event.target instanceof HTMLButtonElement) focusAfterMove.current = event.target;
        }}
        onBlur={event => { if (event.relatedTarget) focusAfterMove.current = null; }}>
        <button type="button" className="wh-name" data-weekly-detail={habit}
          aria-label={`${settings.title}, ${ruleLabel(rule)}, 현재 ${w.count}${ruleUnit(rule)}, ${summary}, 오늘 ${daily}회, 날짜별 기록 보기`}
          onClick={() => inspect(habit)}>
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
  if (!weeks.length) return null;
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
          onClick={() => open({ type: "overview" })}>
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
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
