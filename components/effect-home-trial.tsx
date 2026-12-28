import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  Droplets,
  Footprints,
  NotebookPen,
  RotateCcw,
  Sparkles,
  Dumbbell,
} from "lucide-react";
import type { CollectionArtwork } from "@/lib/constellation/collections";
import { CheckSparkles, playCheckSparkles, stopCheck, completionDelay } from "./check-sparkles";
import { EffectLayer } from "./practice-effect";

const daily = [
  ["물 한 잔 마시기", Droplets],
  ["독서 20분", BookOpen],
  ["점심 산책", Footprints],
  ["스트레칭", Sparkles],
  ["일기 쓰기", NotebookPen],
] as const;
const weekly = ["운동하기", Dumbbell] as const;
const samples = [...daily, weekly];

// A separate in-memory rehearsal. Only artwork is passed in, never real records or write handlers.
export function EffectHomeTrial({ art }: { art: CollectionArtwork }) {
  const [compact, setCompact] = useState(false);
  const [done, setDone] = useState<string[]>([]);
  const [folded, setFolded] = useState<string[]>([]);
  const [expanded, expand] = useState(false);
  const pending = useRef(new Map<string, { timer: number; button: HTMLButtonElement }>());
  const completed = useRef<HTMLButtonElement>(null);

  function cancelAll() {
    for (const { timer, button } of pending.current.values()) {
      clearTimeout(timer);
      stopCheck(button);
    }
    pending.current.clear();
  }
  useEffect(() => cancelAll, []);

  function reset() {
    cancelAll();
    setDone([]);
    setFolded([]);
    expand(false);
  }

  function toggle(name: string, button: HTMLButtonElement) {
    if (done.includes(name)) {
      stopCheck(button);
      clearTimeout(pending.current.get(name)?.timer);
      pending.current.delete(name);
      setDone((previous) => previous.filter((item) => item !== name));
      setFolded((previous) => previous.filter((item) => item !== name));
      return;
    }
    setDone((previous) => [...previous, name]);
    const duration = playCheckSparkles(button);
    const timer = window.setTimeout(() => {
      pending.current.delete(name);
      setFolded((previous) => [...previous, name]);
      if (document.activeElement === button) {
        requestAnimationFrame(() => completed.current?.focus({ preventScroll: true }));
      }
    }, completionDelay(duration));
    pending.current.set(name, { timer, button });
  }

  function row([name, Icon]: (typeof samples)[number]) {
    const checked = done.includes(name);
    return (
      <button
        type="button"
        key={name}
        aria-pressed={checked}
        aria-label={name + " 체험"}
        className={"fx-check" + (compact ? " fx-compact" : "")}
        onClick={(event) => toggle(name, event.currentTarget)}
      >
        <i aria-hidden="true">
          <Icon size={21} />
        </i>
        <div className="fx-label">
          <b>{name}</b>
          <small>{checked ? "실천 완료" : name === weekly[0] ? "이번 주 목표" : "오늘"}</small>
        </div>
        <span aria-hidden="true">{checked && <Check size={15} />}</span>
        <CheckSparkles />
      </button>
    );
  }

  const today = daily.filter(([name]) => !folded.includes(name));
  const count = daily.filter(([name]) => done.includes(name)).length;
  const week = Number(done.includes(weekly[0]));
  return (
    <>
      <div className="fx-density" role="group" aria-label="체험용 습관 보기">
        {["일반", "간편"].map((label, i) => (
          <button
            key={label}
            type="button"
            aria-pressed={compact === Boolean(i)}
            onClick={() => setCompact(Boolean(i))}
          >
            {label}
          </button>
        ))}
      </div>
      <div className={"fx-home" + (compact ? " fx-compact" : "")}>
        <img src={art.homeSrc} alt="" />
        <EffectLayer />
        <div>
          <small>✦ STAGE {art.stage}</small>
          <strong>{art.title}</strong>
          {compact ? (
            <span>
              오늘 {count}/5 · 이번 주 {week}/1
            </span>
          ) : (
            <>
              <span>
                오늘 전체 <b>{count} / 5</b>
              </span>
              <progress aria-label="오늘 체험" value={count} max={5} />
              <span>
                이번 주 목표 <b>{week} / 1</b>
              </span>
            </>
          )}
        </div>
      </div>
      <div className="fx-reset">
        <span>체험 기록만 바뀌어요</span>
        <button type="button" onClick={reset}>
          <RotateCcw size={15} />
          다시 체험
        </button>
      </div>
      <section className="fx-routines" aria-label="체험용 습관">
        {today.length > 0 && <h3>오늘</h3>}
        {today.map(row)}
        {!folded.includes(weekly[0]) && <h3>이번 주</h3>}
        {!folded.includes(weekly[0]) && row(weekly)}
        {folded.length > 0 && (
          <button
            className="fx-done"
            type="button"
            ref={completed}
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            <Check size={17} /> 완료한 습관 {folded.length} <ChevronDown size={16} />
          </button>
        )}
        {expanded && samples.filter(([name]) => folded.includes(name)).map(row)}
        {folded.length === samples.length && <p role="status">오늘의 습관을 모두 마쳤어요</p>}
      </section>
    </>
  );
}
