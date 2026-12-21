"use client";
import { confirmationDeadline } from "@/lib/habits/record-window";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Clock3,
  Minus,
  Pencil,
  Plus,
  Sparkles,
} from "lucide-react";
import type { Week, WeeklyBook, WeeklyCommand } from "@/lib/habits/weekly";
import { ruleUnit } from "@/lib/habits/weekly-labels";
import { weekStart, weeklyBonus } from "@/lib/habits/weekly-policy";
import { addCalendarDays as shift } from "@/lib/habits/record-day";

type Props = {
  book: WeeklyBook;
  today: string;
  ready: boolean;
  save: (cmd: WeeklyCommand) => Promise<void>;
  open: (page: null) => void;
  guard: (dirty: boolean) => void;
};
const days = (week: Week) => week.days.map((d) => d?.count ?? 0);
const short = (d: string) => d.slice(5).replace("-", ".");
function LimitEditor({
  week,
  current,
  ready,
  guard,
  loss,
  submit,
  cancel,
}: {
  week: Week;
  current?: Week;
  ready: boolean;
  guard: Props["guard"];
  loss: number;
  submit: Props["save"];
  cancel: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const [values, update] = useState(() => days(week));
  const [index, choose] = useState(() =>
    6,
  );
  const changed = values.some((v, i) => v !== week.days[i]?.count);
  const stale =
    current?.proof !== week.proof || current?.eligible !== week.eligible;
  const rule = week.rule,
    unit = ruleUnit(rule),
    total = values.reduce((a, b) => a + b, 0);
  const exceeded = total > rule.n;
  const moved = rule.once && changed && total === 1 && week.count === 1;
  const date = (i: number) => short(shift(week.start, i));
  const set = (i: number, n: number) =>
    update((v) => v.map((old, j) => (i === j ? n : old)));
  useEffect(() => {
    guard(changed);
    return () => guard(false);
  }, [changed, guard]);
  return (
    <>
      <div className="wk-scroll">
        <h3 tabIndex={-1} ref={heading}>
          날짜별 기록 수정
        </h3>
        <p>
          {rule.once
            ? "어제 기록만 선택하거나 해제할 수 있어요."
            : "어제 기록만 조정할 수 있어요."}
        </p>
        <div className="wc-editor">
          <div className="wk-row">
            <span className="wk-icon">{week.settings.icon}</span>
            <div className="wk-name">
              {week.settings.title}
              <small>
                주 {rule.n}
                {unit} 이하
              </small>
            </div>
            <span className={exceeded ? "wk-over" : ""}>
              {exceeded
                ? "한도 초과"
                : total === rule.n && rule.n > 0
                  ? "한도 도달"
                  : "한도 이내"}
            </span>
          </div>
          <div className="wc-days">
            {values.map((n, i) => (
              <button
                key={i}
                disabled={!ready || stale || i !== 6}
                aria-label={date(i) + " " + (rule.once ? "기록" : n + "회")}
                aria-pressed={rule.once ? !!n : index === i}
                onClick={() => (rule.once ? set(i, n ? 0 : 1) : choose(i))}
              >
                {"월화수목금토일"[i]}
                <b>{date(i).slice(-2)}</b>
                {rule.once ? (
                  <span>{n ? <Check size={15} /> : "○"}</span>
                ) : (
                  <span>{n ? n + "회" : "–"}</span>
                )}
              </button>
            ))}
          </div>
          {!rule.once && (
            <div className="wc-step">
              <button
                disabled={!ready || stale || !values[index]}
                onClick={() => set(index, values[index] - 1)}
                aria-label="1회 빼기"
              >
                <Minus size={18} />
              </button>
              <span>
                {date(index)}　<b>{values[index]}회</b>
              </span>
              <button
                disabled={
                  !ready || stale || values[index] - days(week)[index] >= 1000
                }
                onClick={() => set(index, values[index] + 1)}
                aria-label="1회 더하기"
              >
                <Plus size={18} />
              </button>
            </div>
          )}
          <div className="wc-total" aria-live="polite">
            <span>{moved ? "기록 날짜" : "지난주 합계"}</span>
            {changed && (
              <>
                {moved ? date(days(week).indexOf(1)) : week.count + unit}
                <ArrowRight size={15} />
              </>
            )}
            <b>{moved ? date(values.indexOf(1)) : total + unit}</b>
          </div>
        </div>
        <p role="status">
          {stale
            ? "기록이 변경됐어요. 취소 후 다시 열어 주세요."
            : !ready
              ? "동기화 후 수정할 수 있어요."
              : changed && week.eligible
                ? `지난주 별빛 ${loss ? "−1점" : "변동 없음"}. ` +
                  (exceeded
                    ? "한도를 초과했어요."
                    : "저장 후 다시 확인해 주세요.")
                : exceeded
                  ? "한도를 초과한 기록은 별빛에 반영되지 않아요."
                  : "저장 후 기록을 선택해 확인해 주세요."}
        </p>
      </div>
      <div className="wc-actions">
        <button
          onClick={() => {
            if (!changed || window.confirm("저장하지 않은 수정을 취소할까요?"))
              cancel();
          }}
        >
          취소
        </button>
        <button
          className="wk-primary"
          disabled={!ready || stale || !changed}
          onClick={() =>
            void submit({
              type: "correctLimit",
              habit: week.habit,
              week: week.start,
              proof: week.proof,
              counts: values,
              confirmed: !!week.eligible,
            })
          }
        >
          변경 내용 저장
        </button>
      </div>
    </>
  );
}
export function WeeklyConfirmation({
  today,
  book,
  open,
  save,
  guard,
  ready,
}: Props) {
  const start = shift(weekStart(today), -7);
  const list = book
    .weeks(start, today)
    .filter(
      (w) =>
        w.rule.mode === "limit" &&
        !w.partial &&
        !book.definition(w.habit, today)?.archived,
    );
  const [selected, setSelected] = useState(new Map<string, string>());
  const [editing, edit] = useState<Week | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const pending = list.filter((w) => w.status === "pending");
  const choices = pending.filter((w) => selected.get(w.habit) === w.proof);
  const valid = book.validIds(start, today);
  const points = weeklyBonus(valid);
  const next = weeklyBonus([...valid, ...choices.map((w) => w.habit)]);
  const deadline = confirmationDeadline(start);
  const submit = async (cmd: WeeklyCommand) => {
    if (lock.current || !ready) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await save(cmd);
      guard(false);
      if (cmd.type === "correctLimit") {
        setSelected((old) => {
          const m = new Map(old);
          m.delete(cmd.habit);
          return m;
        });
        edit(null);
        setMessage(
          "날짜별 기록을 저장했어요." +
            (cmd.confirmed &&
            editing &&
            cmd.counts.reduce((a, b) => a + b, 0) <= editing.rule.n
              ? " 다시 확인해 주세요."
              : ""),
        );
      } else {
        setSelected(new Map());
        setMessage(
          `${choices.length}개를 확인했어요.` +
            (next > points ? ` 별빛 +${next - points}점` : ""),
        );
      }
    } catch {
      setError("기록을 저장하지 못했어요. 최신 기록을 확인해 주세요.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return (
    <div className="wk-wrap wc" aria-busy={busy}>
      {editing ? (
        <LimitEditor
          week={editing}
          current={list.find((w) => w.habit === editing.habit)}
          ready={ready && !busy}
          guard={guard}
          loss={
            points - weeklyBonus(valid.filter((id) => id !== editing.habit))
          }
          submit={submit}
          cancel={() => {
            if (!busy) {
              edit(null);
              setError("");
            }
          }}
        />
      ) : (
        <>
          <div className="wk-scroll">
            <p role="status">
              {!ready
                ? "동기화가 끝나면 확인할 수 있어요."
                : message ||
                  (points === 3
                    ? "지난주 별빛 한도 3점에 도달했어요."
                    : pending.length
                      ? "기록이 맞는 항목을 선택해 주세요."
                      : "확인할 기록이 없어요.")}
            </p>
            {list.map((w) => {
              const u = ruleUnit(w.rule),
                checked =
                  selected.get(w.habit) === w.proof && w.status === "pending";
              return (
                <div key={w.habit} className="wc-card" data-checked={checked}>
                  <label>
                    {w.status === "pending" && (
                      <input
                        type="checkbox"
                        aria-label={
                          w.settings.title +
                          " " +
                          w.count +
                          u +
                          (w.count
                            ? u === "일"
                              ? "이 맞아요"
                              : "가 맞아요"
                            : "로 확인")
                        }
                        disabled={!ready || busy}
                        checked={checked}
                        onChange={() => {
                          const m = new Map(selected);
                          if (checked) m.delete(w.habit);
                          else m.set(w.habit, w.proof);
                          setSelected(m);
                          setMessage("");
                        }}
                      />
                    )}
                    <span className="wk-icon">{w.settings.icon}</span>
                    <span className="wk-name">
                      {w.settings.title}
                      <small>
                        {w.count}
                        {u} 기록 · 주 {w.rule.n}
                        {u} 이하
                      </small>
                    </span>
                  </label>
                  {w.status === "confirmed" && <strong>확인 완료</strong>}
                  {w.status === "over" && (
                    <strong className="wk-over">한도 초과</strong>
                  )}
                  <button
                    className="wc-pen" hidden={today >= deadline}
                    disabled={!ready || busy || today >= deadline}
                    onClick={() => {
                      edit(w);
                      setError("");
                    }}
                    aria-label={w.settings.title + " 날짜별 기록 수정"}
                  >
                    <Pencil size={17} />
                  </button>
                </div>
              );
            })}
            <p className="wc-deadline">
              <Clock3 size={15} />
              {short(deadline)}(화) 오전 5시 전까지 확인·수정 가능
            </p>
          </div>
          <div className="wc-footer">
            <div className="wc-total" aria-live="polite">
              <Sparkles size={18} />
              <span>
                {choices.length ? "확인 후 별빛" : "지난주 별빛"}{" "}
                <small>주 최대 3점</small>
              </span>
              {points !== next && (
                <>
                  {points}점 <ArrowRight size={15} />
                </>
              )}
              {next > 0 && <b>{next}점</b>}
            </div>
            {pending.length > 0 && (
              <button
                disabled={!ready || busy || !choices.length}
                className="wk-primary"
                onClick={() =>
                  void submit({
                    type: "confirm",
                    week: start,
                    selected: choices.map(({ habit, proof }) => ({
                      habit,
                      proof,
                    })),
                  })
                }
              >
                {choices.length
                  ? `선택한 ${choices.length}개 확인하기`
                  : "확인할 기록을 선택해 주세요"}
              </button>
            )}
            <button
              className="text-button full"
              disabled={busy}
              onClick={() => open(null)}
            >
              {pending.length ? "나중에 확인" : "완료"}
            </button>
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
