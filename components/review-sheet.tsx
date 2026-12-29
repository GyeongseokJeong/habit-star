import { UnsavedChangesPrompt } from "./confirm-dialog";
import {
  activityName,
  recordWords,
  recordHint,
  dayText,
  splitMemo,
  joinMemo,
  memoBudget,
  selection,
  openingSelection,
  recordAction,
  recordFeedback,
  recordSaveCopy,
  type RecordFeedback,
} from "@/lib/habits/detail-record";
import { MEMO_MAX_LENGTH } from "@/lib/habits/memo-keywords";
import type { DetailWeek } from "@/lib/habits/detail-week";
import { useLayoutEffect, useId, useRef, useState } from "react";
import {
  Minus,
  Plus,
  Sparkles,
  X,
  Check,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  entityKey,
  type DailyRecordPatch,
  type Entity,
  type Habit,
} from "@/lib/habits/domain";
import {
  dayGrowth,
  lockedCollectionId,
  selectedCollectionId,
} from "@/lib/constellation/collection-growth";
import {
  collectionAccess,
  resolveCollection,
} from "@/lib/constellation/collections";
import { ruleLabel } from "@/lib/habits/weekly-labels";
import { dailyCorrection } from "@/lib/habits/record-window";
import {
  weeklyChanges,
  type WeeklyCommand,
  type Week,
} from "@/lib/habits/weekly";
import type { State } from "@/lib/habits/repository";
import { shortDate } from "./review-graph";
import { formatReflectionSchedule } from "@/lib/habits/weekly-reflection";
import { weekStart } from "@/lib/habits/weekly-policy";
import type { Item } from "@/lib/habits/review";

export type EditContext = {
  state: State;
  member: boolean;
  today: string;
  points: Record<string, number>;
  save: (cmd: WeeklyCommand) => Promise<void>;
  correct: (base: Entity, patch: DailyRecordPatch) => Promise<string | void>;
  notify: (message: string) => void;
  declined: (id: string) => boolean;
  haptic?: () => Promise<void>;
};
export function ReviewSheet({
  context,
  item,
  day,
  week,
  daily,
  summary,
  close,
}: {
  context: EditContext;
  item: Item;
  day: string;
  week?: Week;
  daily?: Habit;
  summary: DetailWeek;
  close: (feedback?: RecordFeedback) => void;
}) {
  const { state, today, member } = context;
  const [initial] = useState(() => {
    const row = week?.days.find((d) => d?.day === day);
    return {
      base: state.entities[entityKey("habit_entries", item.id, day)],
      row,
      count: row?.count ?? Number(!!daily?.completed),
      memo: row?.memo ?? daily?.memo ?? "",
      rating: row?.rating ?? daily?.rating ?? 0,
    };
  });
  const words = recordWords(item.title, week?.rule);
  const limit = week?.rule.mode === "limit";
  const only =
    week?.rule.mode === "goal" && week.count >= week.rule.n && !initial.count;
  const original = selection(
    initial.count,
    limit,
    !!initial.row?.explicitZero || week?.status === "confirmed",
  );
  const [opening] = useState(() =>
    openingSelection(original, {
      today: day === today,
      memo: initial.memo,
      rule: week?.rule,
      previous: initial.row
        ? initial.row.changes.length > 0
        : context.declined(item.id),
      only,
    }),
  );
  const [value, choose] = useState(opening);
  const count = value ?? 0;
  const explicitZero = original === null && value === 0;
  const [{ body, tags }, setMemo] = useState(() =>
    splitMemo(initial.memo, words),
  );
  const memo = joinMemo(
    body.trim() || tags.length || body === initial.memo ? body : "",
    tags,
  );
  const [more, expand] = useState(false);
  const [error, fail] = useState("");
  const [saving, busy] = useState(false);
  const [discardPrompt, setDiscardPrompt] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const lock = useRef(false);
  const mounted = useRef(false);
  const drag = useRef<number | null>(null);
  const id = useId();
  const memoChanged = memo !== initial.memo;
  const changed = value !== original || memoChanged;
  const atLimit = memo.length >= MEMO_MAX_LENGTH;
  useLayoutEffect(() => {
    mounted.current = true;
    const el = dialog.current!;
    const opener = document.activeElement;
    const viewport = window.visualViewport;
    function fit() {
      if (!viewport) return;
      el.style.setProperty("--sheet-height", viewport.height + "px");
      el.style.bottom =
        Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) +
        "px";
      if (document.activeElement === area.current)
        area.current?.scrollIntoView({ block: "nearest" });
    }
    el.showModal();
    fit();
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    return () => {
      mounted.current = false;
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      el.close();
      // During discard the portalled confirmation still makes the page inert
      // until React removes both dialogs in this commit.
      queueMicrotask(() => {
        if (
          opener instanceof HTMLElement &&
          opener.isConnected &&
          document.activeElement === document.body
        )
          opener.focus({ preventScroll: true });
      });
    };
  }, []);
  useLayoutEffect(() => {
    const el = area.current!;
    function resize() {
      el.style.height = "auto";
      el.style.height = el.scrollHeight + 2 + "px";
    }
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [body]);
  function toggle(word: string) {
    const next = tags.includes(word)
      ? tags.filter((t) => t !== word)
      : [...tags, word];
    if (joinMemo(body, next).length > MEMO_MAX_LENGTH) {
      fail("키워드와 구분자를 포함해 500자까지 저장할 수 있어요.");
      return;
    }
    fail("");
    setMemo({ body, tags: next });
  }
  function cancel() {
    if (lock.current || discardPrompt) return;
    if (changed && (memoChanged || value !== opening)) setDiscardPrompt(true);
    else close();
  }
  const rating = count ? initial.rating : 0;
  const patch = { completed: count > 0, rating, memo };
  const command: WeeklyCommand | undefined = initial.row
    ? {
        type: "edit",
        day,
        habit: item.id,
        revision: initial.row.revision,
        ...(explicitZero && { explicitZero: true }),
        count,
        rating,
        memo,
      }
    : undefined;
  const owner =
    lockedCollectionId(state, day) ?? selectedCollectionId(state, day);
  const before = context.points[owner] ?? 0;
  let after = before,
    valid = memo.length <= MEMO_MAX_LENGTH && (!item.weekly || !!command);
  try {
    const changes = command
      ? weeklyChanges(
          state,
          command,
          today,
          member
            ? state.timezone
            : Intl.DateTimeFormat().resolvedOptions().timeZone,
          member,
        )
      : dailyCorrection(state, today, initial.base, patch);
    const projected = { ...state, entities: { ...state.entities } };
    for (const c of changes)
      projected.entities[c.key] = { ...c, version: c.base?.version ?? 0 };
    after += dayGrowth(projected, day) - dayGrowth(state, day);
  } catch {
    valid = false;
  }
  const max =
    !week || week.rule.once
      ? 1
      : week.rule.mode === "goal"
        ? week.rule.n - week.count + initial.count
        : initial.count + 1000;
  const revised = week ? week.count - initial.count + count : 0;
  const canAdd =
    count < initial.count ||
    (count < max &&
      (!week ||
        week.rule.mode === "limit" ||
        week.count - initial.count + count < week.rule.n));
  async function submit() {
    if (lock.current || !valid || !changed) return;
    lock.current = true;
    busy(true);
    try {
      const message = command
        ? await context.save(command)
        : await context.correct(initial.base, patch);
      if (!mounted.current) return;
      const feedback = recordFeedback(
        initial.count,
        count,
        week?.count ?? summary.count ?? 0,
        week?.rule,
      );
      const saved =
        value === original
          ? (memo ? "메모만 저장했어요" : "메모를 지웠어요") +
            " · " +
            dayText(original ?? "unknown", item.title, week?.rule) +
            " 유지"
          : (day === today ? "오늘" : +day.slice(-2) + "일") +
            (feedback?.kind === "decrease" && !count
              ? "의 실천을 취소했어요"
              : " 기록을 저장했어요");
      close(feedback);
      context.notify(message || saved);
    } catch {
      fail(
        "기록을 저장하지 못했어요. 입력 내용을 확인하고 다시 시도해 주세요.",
      );
      busy(false);
      lock.current = false;
    }
  }
  const activity = activityName(item.title);
  const action =
    limit && original === 0
      ? "기록 수정"
      : recordAction(original, !!initial.memo, only);
  const title = (day === today ? "오늘" : +day.slice(-2) + "일") + " " + action;
  const hint = recordHint({
    rule: week?.rule,
    before: original,
    value,
    total: week?.count ?? summary.count ?? 0,
    target: summary.target,
    only,
    memoChanged,
    hasMemo: !!memo,
    title: item.title,
    partial: week?.partial,
    current: summary.start === weekStart(today),
  });
  const { label: saveLabel, note } = recordSaveCopy({
    original,
    value,
    rule: week?.rule,
    memoChanged,
    hasMemo: !!memo,
    only,
    title: item.title,
  });
  const showNote = changed && valid && !error && !!note;
  const showHint = !showNote || (value !== original && !!week);
  const labels = limit
    ? [activity + " 없음", activity + "함"]
    : ["미완료", "실천 완료"];
  return (
    <dialog
      className="rv-sheet record-sheet"
      aria-labelledby={id + "-title"}
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right)
            cancel();
        }
      }}
    >
      <div
        className="hd-drag"
        aria-hidden="true"
        onPointerDown={(e) => {
          drag.current = e.clientY;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerCancel={() => (drag.current = null)}
        onPointerUp={(e) => {
          if (drag.current !== null && e.clientY - drag.current > 52) cancel();
          drag.current = null;
        }}
      />
      <div className="modal-top">
        <h2 id={id + "-title"}>{title}</h2>
        <button disabled={saving} onClick={cancel} aria-label="닫기">
          <X size={20} />
        </button>
      </div>
      {discardPrompt && (
        <UnsavedChangesPrompt
          onContinue={() => setDiscardPrompt(false)}
          onDiscard={() => close()}
        />
      )}
      <div className="record-body">
        <div className="record-habit">
          <span aria-hidden="true">{item.icon}</span>
          <div>
            <strong>{item.title}</strong>
            <small>
              {shortDate(day)} ·{" "}
              {week
                ? ruleLabel(week.rule, item.title)
                : daily && formatReflectionSchedule(daily)}
            </small>
          </div>
        </div>
        {!only && (
          <fieldset disabled={saving}>
            <legend>
              {limit
                ? activity + " 기록"
                : day === today
                  ? "오늘의 실천"
                  : "이날의 실천"}
            </legend>
            {week && !week.rule.once ? (
              <>
                <div className="record-step">
                  <button
                    aria-label="기록 줄이기"
                    disabled={!count}
                    onClick={() =>
                      choose(
                        count === 1 && original === null ? null : count - 1,
                      )
                    }
                  >
                    <Minus size={18} />
                  </button>
                  <strong role="status">
                    {value === null ? "미확인" : value + "회"}
                  </strong>
                  <button
                    aria-label="기록 늘리기"
                    disabled={!canAdd}
                    onClick={() => choose(count + 1)}
                  >
                    <Plus size={18} />
                  </button>
                </div>
                {limit && (
                  <button
                    className="record-zero"
                    aria-pressed={value === 0}
                    onClick={() =>
                      choose(value === 0 && original === null ? null : 0)
                    }
                  >
                    {activity} 없음 (0회)
                  </button>
                )}
              </>
            ) : (
              <div className="record-options" data-limit={limit}>
                {labels.map((label, n) => (
                  <button
                    key={label}
                    aria-pressed={value === n}
                    disabled={n === 1 && value !== 1 && !canAdd}
                    onClick={() =>
                      choose(n === value && original === null ? null : n)
                    }
                  >
                    {value === n && <Check aria-hidden="true" size={16} />}
                    {label}
                  </button>
                ))}
              </div>
            )}
            {original === null && value !== null && (
              <button className="record-reset" onClick={() => choose(null)}>
                선택 취소
              </button>
            )}
          </fieldset>
        )}
        <p
          hidden={!showHint}
          className="record-hint"
          role="status"
          data-over={limit && revised > summary.target && value !== original}
        >
          {hint}
        </p>
        {week?.eligible === 1 && count !== initial.count && (
          <p role="alert">
            횟수를 바꾸면 기존 확인이 취소돼요. 화요일 오전 5시 전에 다시 확인해
            주세요.
          </p>
        )}
        <div className="record-label">
          <label htmlFor={id}>
            메모 <small>(선택)</small>
          </label>
          {!!memo && (
            <small>
              {memo.length} / {MEMO_MAX_LENGTH}
            </small>
          )}
        </div>
        <div className="record-chips" role="group" aria-label="메모 키워드">
          {words.map((word, i) =>
            i < 3 || more || tags.includes(word) ? (
              <button
                key={word}
                disabled={saving}
                aria-pressed={tags.includes(word)}
                onClick={() => toggle(word)}
              >
                {tags.includes(word) && <Check size={14} aria-hidden="true" />}
                {word}
              </button>
            ) : null,
          )}
          <button aria-expanded={more} onClick={() => expand(!more)}>
            {more ? "접기" : "더보기"}
            {more ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
        <textarea
          id={id}
          ref={area}
          rows={1}
          maxLength={memoBudget(tags)}
          value={body}
          placeholder="이날의 느낌을 남겨보세요."
          disabled={saving}
          onChange={(e) => {
            fail("");
            setMemo({ body: e.target.value, tags });
          }}
        />
        {atLimit && (
          <small role="status">키워드 포함 500자까지 입력할 수 있어요.</small>
        )}
        {valid && before !== after && (
          <div className="rv-credit">
            <Sparkles size={16} />
            {
              resolveCollection(
                owner,
                collectionAccess(state.collectionOwnedIds ?? []).owned,
              ).label
            }
            <b>
              {before} → {after}점
            </b>
          </div>
        )}
      </div>
      <div className="record-save">
        {(error || !valid) && (
          <p role="alert">
            {error || "기록이 변경되었어요. 닫고 다시 확인해 주세요."}
          </p>
        )}
        {showNote && (
          <p className="record-save-note" id={id + "-save-note"} role="status">
            {note}
          </p>
        )}
        <button
          aria-describedby={showNote ? id + "-save-note" : undefined}
          disabled={saving || !valid || !changed}
          onClick={submit}
        >
          {saving ? "저장 중…" : saveLabel}
        </button>
      </div>
    </dialog>
  );
}
