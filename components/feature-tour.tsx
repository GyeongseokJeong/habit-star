"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, Coffee, Dumbbell, Sparkles } from "lucide-react";

import { ruleLabel } from "@/lib/habits/weekly-labels";
import { validRule, type Rule } from "@/lib/habits/weekly-policy";
import { RepeatFields, WEEKDAYS } from "./repeat-fields";
import { RecapExample } from "./tour-recap";
import { HistoryExample } from "./tour-history";

const slides = [
  [
    "주간 습관",
    "매일이 아니어도 괜찮아요",
    "운동은 주 3회, 커피는 주 1회 이하처럼 내 생활에 맞는 습관을 만들 수 있어요.",
  ],
  ["습관별 기록", "꾸준함이 한눈에 보여요", "습관 상세에서 ‘최근 4주’를 눌러 예시 기록을 주별로 비교해 보세요."],
  [
    "월간·연간 결산",
    "기록을 별빛으로 남겨요",
    "한 달과 한 해의 기록을 별빛 카드로 간직해 보세요. 예시로 미리 볼 수 있어요.",
  ],
];
function Choice({
  labels,
  selected,
  change,
}: {
  labels: string[];
  selected: number;
  change: (n: number) => void;
}) {
  return (
    <div className="up-choices">
      {labels.map((label, i) => (
        <button type="button" key={label} aria-pressed={i === selected} onClick={() => change(i)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function WeeklyExample() {
  const [mode, setMode] = useState<"daily" | Rule["mode"]>("goal");
  const [targets, setTargets] = useState<Record<Rule["mode"], Rule>>({
    goal: { mode: "goal", n: 3, once: true },
    limit: { mode: "limit", n: 1, once: false },
  });
  const [widget, setWidget] = useState(false);
  const [days, setDays] = useState(WEEKDAYS);
  const rule = mode === "daily" ? null : targets[mode];
  const Icon = mode === "limit" ? Coffee : Dumbbell;
  const title = mode === "limit" ? "커피 줄이기" : "근력 운동";
  return (
    <>
      <div className="up-box habit-editor-form habit-editor-creation-b2">
        <div className="up-row">
          <span className="up-symbol"><Icon size={21} /></span>
          <div>
            <strong>{title}</strong>
            <small aria-live="polite">{rule && !validRule(rule) ? "횟수를 확인해 주세요" : ruleLabel(rule, title)}</small>
          </div>
        </div>
        <RepeatFields
          title={title}
          rule={rule}
          onMode={setMode}
          updateRule={(patch) => {
            if (mode !== "daily") setTargets(prev => ({ ...prev, [mode]: { ...prev[mode], ...patch } }));
          }}
          selectedDays={days}
          onDays={setDays}
          widget={widget}
          onWidget={setWidget}
          partialWeek
        />
      </div>
      <small>예시 설정은 저장되지 않아요.</small>
    </>
  );
}
// Examples have only component-local state. Never read or edit a habit or a sealed report.
export function FeatureTour({ replay = false, onClose }: { replay?: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(replay ? 0 : -1);
  const [annual, setAnnual] = useState(false);
  const [month, setMonth] = useState("2025-01");
  const [preview, setPreview] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const back = () => {
    // Android routes its Back button to the tour even when a nested sheet is open.
    const sheet = ref.current?.querySelector<HTMLDialogElement>("dialog[open]");
    if (sheet) {
      sheet.dispatchEvent(new Event("cancel", { cancelable: true }));
      return;
    }
    if (preview) setPreview(false);
    else if (step > (replay ? 0 : -1)) setStep(step - 1);
    else onClose();
  };
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const previous = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = previous;
    };
  }, []);
  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.closest("section")?.scrollTo(0, 0);
  }, [step, preview]);
  return (
    <dialog
      className="up-tour"
      ref={ref}
      aria-labelledby="up-title"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        back();
      }}
    >
      {step === -1 ? (
        <>
          <section className="up-welcome">
            <div className="up-logo">
              <Sparkles size={46} />
            </div>
            <b>업데이트 완료</b>
            <h2 ref={title} id="up-title" tabIndex={-1}>
              새로워진 별하루
            </h2>
            <p>
              한 주의 목표를 세우고,
              <br />
              차곡차곡 쌓인 나의 기록을 만나보세요.
            </p>
          </section>
          <footer>
            <button type="button" className="primary" onClick={() => setStep(0)}>
              새로운 기능 살펴보기
            </button>
            <button type="button" data-update-back onClick={onClose}>
              바로 시작하기
            </button>
          </footer>
        </>
      ) : (
        <>
          <header className="up-between">
            <button type="button" className="icon-button" data-update-back aria-label="이전 화면" onClick={back}>
              <ChevronLeft size={19} />
            </button>
            <strong>{preview ? "결산 카드 미리보기" : "새로운 기능"}</strong>
            {preview ? (
              <span />
            ) : (
              <button type="button" onClick={onClose}>
                {replay ? "닫기" : "건너뛰기"}
              </button>
            )}
          </header>
          <section
            onTouchStart={(e) => {
              start.current = null;
              if (e.touches.length !== 1 || (e.target as Element).closest(".hd-swipe,dialog[open] dialog")) return;
              const t = e.touches[0];
              start.current = { x: t.clientX, y: t.clientY };
            }}
            onTouchCancel={() => { start.current = null; }}
            onTouchEnd={(e) => {
              const from = start.current;
              start.current = null;
              if (!from || preview) return;
              const t = e.changedTouches[0],
                dx = t.clientX - from.x;
              if (Math.abs(dx) > 64 && Math.abs(dx) > 2 * Math.abs(t.clientY - from.y))
                setStep(Math.min(2, Math.max(0, step + (dx < 0 ? 1 : -1))));
            }}
          >
            {preview ? (
              <>
                <h2 id="up-title" className="sr-only" ref={title} tabIndex={-1}>
                  결산 카드 예시
                </h2>
                <RecapExample period={annual ? "2025" : month} preview />
              </>
            ) : (
              <>
                <b>{slides[step][0]}</b>
                <h2 ref={title} id="up-title" tabIndex={-1}>
                  {slides[step][1]}
                </h2>
                <p>{slides[step][2]}</p>
                {step === 0 ? (
                  <WeeklyExample />
                ) : step === 1 ? (
                  <HistoryExample />
                ) : (
                  <>
                    <Choice labels={["월간 결산", "연간 결산"]} selected={Number(annual)} change={i => setAnnual(i === 1)} />
                    <RecapExample
                      period={annual ? "2025" : month}
                      onOpen={period => {
                        setMonth(period);
                        setAnnual(false);
                        title.current?.focus({ preventScroll: true });
                        title.current?.closest("section")?.scrollTo(0, 0);
                      }}
                      onPreview={() => setPreview(true)}
                    />
                  </>
                )}
              </>
            )}
          </section>
          <footer>
            {!preview && (
              <div className="up-dots">
                {slides.map(([name], i) => (
                  <button
                    key={name}
                    type="button"
                    aria-label={name}
                    aria-pressed={step === i}
                    onClick={() => setStep(i)}
                  >
                    <span />
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              className="primary"
              onClick={preview ? back : step === 2 ? onClose : () => setStep(step + 1)}
            >
              {preview ? "확인" : step < 2 ? "다음" : replay ? "설정으로 돌아가기" : "홈으로 가기"}
            </button>
          </footer>
        </>
      )}
    </dialog>
  );
}
