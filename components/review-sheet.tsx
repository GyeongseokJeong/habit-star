import { useEffect, useRef, useState } from "react";
import { Minus, Plus, Sparkles, X } from "lucide-react";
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
import { ruleUnit, limitActivity } from "@/lib/habits/weekly-labels";
import { dailyCorrection } from "@/lib/habits/record-window";
import {
  weeklyChanges,
  type WeeklyCommand,
  type Week,
} from "@/lib/habits/weekly";
import type { State } from "@/lib/habits/repository";
import { shortDate } from "./review-graph";
import { addCalendarDays as shift } from "@/lib/habits/record-day";
import type { Item } from "@/lib/habits/review";

export type EditContext = {
  state: State;
  member: boolean;
  today: string;
  points: Record<string, number>;
  save: (cmd: WeeklyCommand) => Promise<void>;
  correct: (base: Entity, patch: DailyRecordPatch) => Promise<void>;
};
export function ReviewSheet({
  context,
  item,
  day,
  week,
  daily,
  close,
}: {
  context: EditContext;
  item: Item;
  day: string;
  week?: Week;
  daily?: Habit;
  close: () => void;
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
  const [count, setCount] = useState(initial.count),
    [memo, write] = useState(initial.memo);
  const [error, fail] = useState(""),
    [saving, busy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const lock = useRef(false);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const [zero, markZero] = useState(false);
  const limit = week?.rule.mode === "limit";
  const canMarkZero =
    limit &&
    !count &&
    !initial.row?.explicitZero &&
    week?.status !== "confirmed";
  const explicitZero = canMarkZero && (zero || initial.count > 0);
  const changed =
    explicitZero || count !== initial.count || memo !== initial.memo;
  function cancel() {
    if (
      !lock.current &&
      (!changed || window.confirm("저장하지 않은 수정을 취소할까요?"))
    )
      close();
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
    valid = true;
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
    count < max &&
    (!week ||
      week.rule.mode === "limit" ||
      week.count - initial.count + count < week.rule.n);
  async function submit() {
    if (lock.current || !valid || !changed) return;
    lock.current = true;
    busy(true);
    try {
      if (command) await context.save(command);
      else await context.correct(initial.base, patch);
      close();
    } catch {
      fail("기록이나 날짜가 바뀌었어요. 닫고 다시 확인해 주세요.");
      busy(false);
      lock.current = false;
    }
  }
  return (
    <dialog
      className="rv-sheet"
      aria-label="기록 수정"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }}
    >
      <div className="modal-top">
        <h2>기록 수정</h2>
        <button onClick={cancel} aria-label="닫기">
          <X size={20} />
        </button>
      </div>
      <p>
        {item.icon} {item.title} · {shortDate(day)}
      </p>
      <div className="rv-step">
        <span>{week?.rule.mode === "limit" ? "발생 기록" : "실천 기록"}</span>
        <button
          aria-label="기록 줄이기"
          disabled={saving || !count}
          onClick={() => setCount(count - 1)}
        >
          <Minus size={18} />
        </button>
        <strong>
          {canMarkZero && !explicitZero
            ? "미입력"
            : week
              ? count + "회"
              : count
                ? "완료"
                : "미완료"}
        </strong>
        <button
          aria-label="기록 늘리기"
          disabled={saving || !canAdd}
          onClick={() => setCount(count + 1)}
        >
          <Plus size={18} />
        </button>
      </div>
      {canMarkZero && initial.count === 0 && (
        <button
          type="button"
          className="rv-zero"
          disabled={saving}
          aria-pressed={zero}
          onClick={() => markZero(!zero)}
        >
          {zero ? "✓ " : ""}이날 발생 없음 (0회)
        </button>
      )}
      {week?.rule.mode === "limit" &&
        !(canMarkZero && !explicitZero && !revised) && (
          <p>
            {limitActivity(item.title) || item.title} 기록 · {revised}
            {ruleUnit(week.rule)} ·{" "}
            {revised > week.rule.n
              ? "초과"
              : !week.rule.n
                ? "유지 중"
                : "한도 이내"}
          </p>
        )}
      <textarea
        aria-label="메모"
        maxLength={500}
        placeholder="메모 (선택)"
        value={memo}
        disabled={saving}
        onChange={(e) => write(e.target.value)}
      />
      <div className="rv-credit">
        <Sparkles size={16} />
        {
          resolveCollection(
            owner,
            collectionAccess(state.collectionOwnedIds ?? []).owned,
          ).label
        }
        <b>{valid ? before + " → " + after + "점" : "—"}</b>
      </div>
      <small>{shortDate(shift(day, 2))} 오전 5시 마감</small>
      {week?.eligible === 1 && count !== initial.count && (
        <p>기존 확인이 취소돼요. 마감 전에 다시 확인해 주세요.</p>
      )}
      {(error || !valid) && (
        <p role="alert">
          {error || "수정할 수 없는 기록이에요. 최신 상태를 확인해 주세요."}
        </p>
      )}
      <div className="rv-actions">
        <button onClick={cancel}>취소</button>
        <button disabled={saving || !valid || !changed} onClick={submit}>
          저장
        </button>
      </div>
    </dialog>
  );
}
