"use client";
import { useEffect, useRef, useState } from "react";
import type { Notify } from "./home-notice";
import { Check, ChevronRight, CircleAlert, Pencil, Plus, Sparkles } from "lucide-react";
import { addCalendarDays as shift } from "@/lib/habits/record-day";
import {
  weekStart,
  weeklyBonus,
  weeklyResult,
  type Rule,
} from "@/lib/habits/weekly-policy";
import {
  type WeeklyBook,
  type WeeklyCommand,
  type Week,
  type Settings,
} from "@/lib/habits/weekly";

export type WeeklyPage =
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
export const ruleLabel = (rule: Rule | null) =>
  rule
    ? "주 " +
      rule.n +
      "회 " +
      (rule.mode === "goal" ? "이상" : "이하") +
      (rule.once ? " · 하루 한 번" : " · 하루 여러 번")
    : "요일 지정";
const errorLabel = (e: unknown) =>
  e instanceof Error && e.message === "day_changed"
    ? "기록일이 바뀌었어요. 다시 열어 주세요."
    : "기록을 저장하지 못했어요. 최신 기록을 확인해 주세요.";

function homeWeekStatus(w: Week) {
  if (w.rule.mode === "goal")
    return w.status === "progress"
      ? `${w.rule.n - w.count}회 남음`
      : statusLabel[w.status];
  if (!w.count && !w.rule.n) return "유지 중";
  if (w.status === "over") return `${w.count - w.rule.n}회 초과`;
  return w.status === "within" ? `최대 ${w.rule.n}회` : statusLabel[w.status];
}

export function WeeklySection({
  today,
  book,
  open,
  save,
  group,
  compact,
  notify,
}: Actions & { group: string; compact: boolean; notify: Notify }) {
  const start = weekStart(today);
  const weeks = book
    .weeks(start, today)
    .filter((w) => group === "all" || group === w.settings.timeGroup);
  const previous = book.weeks(shift(start, -7), today);
  const pending = previous.filter(
    (w) => w.status === "pending" && !book.definition(w.habit, today)?.archived,
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const guard = useRef(new Map<string, number>());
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
  async function record(w: Week) {
    const habit = w.habit;
    if (busy || performance.now() < (guard.current.get(habit) ?? 0)) return;
    guard.current.set(habit, performance.now() + 350);
    const row = book.daily(habit, today);
    const target = w.rule.once && row?.active.at(-1);
    const id = crypto.randomUUID();
    setBusy(true);
    setError("");
    try {
      if (target && row) {
        await save({ type: "undo", habit, day: today, target });
        removed.current.set(habit, {
          revision: row.revision,
          rating: row.rating,
        });
        notify(w.settings.title + " · 오늘 기록 취소", () => add(habit, id, true), habit);
      } else {
        await add(habit, id);
        const message = w.rule.once && w.rule.mode === "goal" ? " · 오늘 실천" : " · 1회 기록";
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
      setError(errorLabel(e));
    } finally {
      setBusy(false);
    }
  }
  if (!weeks.length && (!pending.length || group !== "all")) return null;
  return (
    <section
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
        <button type="button" onClick={() => open({ type: "review" })}>
          돌아보기 <ChevronRight size={16} />
        </button>
      </div>
      {weeks.map((w) => {
        const goal = w.rule.mode === "goal";
        const daily = book.daily(w.habit, today)?.count ?? 0;
        const checked = w.rule.once && daily > 0;
        const actionLabel = goal ? "실천" : w.settings.title === "금주" ? "음주 기록" : "기록";
        const label = !w.rule.once ? "1회" : checked ? (goal ? "오늘 실천" : "오늘 기록") : actionLabel;
        const state = homeWeekStatus(w);
        return (
          <article
            key={w.habit}
            className="wh-card wh-row"
            data-mode={w.rule.mode}
            data-status={w.rule.n === 0 && !w.count ? "within" : w.status}
          >
            <button
              className="wh-name"
              aria-label={`${w.settings.title}, ${ruleLabel(w.rule)}, 현재 ${w.count}회, ${state}, 날짜별 기록 보기`}
              onClick={() =>
                open({ type: "detail", habit: w.habit, date: today })
              }
            >
              <span className="wh-icon" aria-hidden="true">
                {w.settings.icon}
              </span>
              <span className="wh-info">
                <span className="wh-title">
                  <strong>{w.settings.title}</strong>
                  <span className="wh-badge">
                    {goal ? "목표" : w.rule.n === 0 ? "0회 제한" : "제한"}
                  </span>
                </span>
                <small className="wh-count">
                  <span>
                    <b>{w.count}</b>
                    {goal ? `/${w.rule.n}회` : "회 기록"}
                  </span>
                  <em>
                    {w.status === "over" && <CircleAlert size={13} aria-hidden="true" />}
                    {w.status === "achieved" && (
                      <Sparkles size={13} aria-hidden="true" />
                    )}
                    {state}
                  </em>
                  {!w.rule.once && daily > 0 && <span>오늘 {daily}회</span>}
                </small>
                {goal && !compact && w.rule.n <= 7 && (
                  <progress
                    className={w.rule.n > 1 ? "segmented-goal" : undefined}
                    style={{ "--segments": w.rule.n } as React.CSSProperties}
                    value={Math.min(w.count, w.rule.n)}
                    max={w.rule.n}
                    aria-label="주간 목표 진행률"
                  />
                )}
                {w.next && <small>다음 주부터 {ruleLabel(w.next.rule)}</small>}
              </span>
            </button>
            <button
              type="button"
              className="wh-action"
              data-home-record={w.habit}
              aria-pressed={w.rule.once ? checked : undefined}
              disabled={busy}
              onClick={(event) => {
                // The second DOM click may arrive late when the main thread was busy committing IndexedDB.
                if (event.detail <= 1) void record(w);
              }}
              aria-label={
                w.settings.title +
                (checked ? " 오늘 기록 취소" : goal ? " 실천하기" : " 1회 기록")
              }
            >
              {checked ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Plus size={16} aria-hidden="true" />
              )}{" "}
              {label}
            </button>
          </article>
        );
      })}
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
  week,
}: Pick<Actions, "today" | "book" | "open"> & { beforeBonus?: number; week?: string }) {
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
                  <b>{w ? w.count + "회" : "—"}</b>
                  {w && (
                    <>
                      <small>{statusLabel[w.status]}</small>
                      <small>
                        {w.rule.n}회 {w.rule.mode === "goal" ? "이상" : "이하"}
                      </small>
                    </>
                  )}
                </button>
              ))}
            </div>
            <small>
              4주 누적 {series.reduce((n, w) => n + (w?.count ?? 0), 0)}회
              {streak > 0 && " · " + streak + "주 연속 달성"}
            </small>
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
              {w.count ? w.count + "회가 맞아요" : "0회로 확인"}
            </label>
          ) : (
            <p>
              {w.count}회 · {statusLabel[w.status]}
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
  const [rating, setRating] = useState(row?.rating ?? 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = !!row && (count !== row.count || memo !== row.memo || rating !== row.rating);
  useEffect(() => {
    guard(dirty);
    return () => guard(false);
  }, [guard, dirty]);
  if (!week) return <p>이 주에는 기록할 습관이 없어요.</p>;
  const locked = start < shift(current, -7) || latest?.archived || date > today || !row;
  const total = week.count + count - (row?.count ?? 0);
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
      <small>{ruleLabel(week.rule)}</small>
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
          {total}회 · {statusLabel[preview.status]}
        </b>
        <small>
          {dateLabel(start)} – {dateLabel(week.end)}
        </small>
      </div>
      <div className="wh-dates">
        {week.days.map((d, i) => {
          const key = shift(start, i);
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
              <span>{d && key <= today ? (date === key ? count : d.count) + "회" : "—"}</span>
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
                onChange={(e) => setCount(Number(e.target.checked))}
              />
              1회 기록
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
              <b>{count}회</b>
              <button type="button" aria-label="1회 더하기" onClick={() => setCount(count + 1)}>
                +
              </button>
            </div>
          )}
          {week.rule.mode === "goal" && count > 0 && (
            <div className="wh-stars" role="group" aria-label="선택 별점">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={rating === n}
                  aria-label={n + "점"}
                  onClick={() => setRating(rating === n ? 0 : n)}
                >
                  {rating >= n ? "★" : "☆"}
                </button>
              ))}
            </div>
          )}
          <label className="field">
            메모 (선택)
            <textarea maxLength={500} rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} />
          </label>
        </fieldset>
      )}
      {!!week.eligible && count !== row?.count && (
        <p role="status">횟수를 바꾸면 다시 확인해야 해요. 지난주 별빛 {loss ? "−1점" : "변동 없음"}</p>
      )}
      {error && <p role="alert">{error}</p>}
      {!locked && row && (
        <button
          className="primary full"
          disabled={busy || !dirty}
          onClick={async () => {
            setBusy(true);
            try {
              await save({
                type: "edit",
                habit,
                day: date,
                count,
                memo,
                rating: count ? rating : 0,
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
