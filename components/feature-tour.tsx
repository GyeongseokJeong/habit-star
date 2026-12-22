"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, Coffee, Dumbbell, Image as ImageIcon, Minus, Plus, Sparkles } from "lucide-react";

const slides = [
  [
    "주간 습관",
    "매일이 아니어도 괜찮아요",
    "운동은 주 3회, 커피는 주 1회 이하처럼 내 생활에 맞는 습관을 만들 수 있어요.",
  ],
  ["습관별 기록", "꾸준함이 한눈에 보여요", "최근 4주 동안 얼마나 실천했는지 주별로 비교할 수 있어요."],
  [
    "월간·연간 결산",
    "기록을 별빛으로 남겨요",
    "한 달, 한 해 동안 실천한 날과 모은 별빛을 나만의 카드로 간직할 수 있어요.",
  ],
];
const weeks = [
  ["11.30 – 12.06", 2],
  ["12.07 – 12.13", 3],
  ["12.14 – 12.20", 2],
  ["12.21 – 12.27", 1],
] as const;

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
  const [mode, setMode] = useState(0);
  const [count, setCount] = useState(3);
  const Icon = mode ? Coffee : Dumbbell;
  return (
    <>
      <div className="up-box">
        <div className="up-row">
          <span className="up-symbol">
            <Icon size={21} />
          </span>
          <div>
            <strong>{mode ? "커피 줄이기" : "근력 운동"}</strong>
            <small>
              주 {count}회 {mode ? (count ? "이하" : "") : "목표"}
            </small>
          </div>
        </div>
        <Choice
          labels={["주간 목표", "주간 제한"]}
          selected={mode}
          change={(i) => {
            if (mode !== i) {
              setMode(i);
              setCount(i ? 1 : 3);
            }
          }}
        />
        <div className="up-count">
          <button
            type="button"
            aria-label="횟수 줄이기"
            disabled={count <= (mode ? 0 : 1)}
            onClick={() => setCount(count - 1)}
          >
            <Minus size={17} />
          </button>
          <strong aria-live="polite">
            주 {count}회{mode && count ? " 이하" : ""}
          </strong>
          <button type="button" aria-label="횟수 늘리기" disabled={count >= 7} onClick={() => setCount(count + 1)}>
            <Plus size={17} />
          </button>
        </div>
      </div>
      <small>예시에서 목표나 제한을 고르고 횟수를 바꿔 보세요.</small>
    </>
  );
}
function HistoryExample() {
  const [week, setWeek] = useState(3);
  const [date, n] = weeks[week];
  return (
    <>
      <div className="up-box">
        <div className="up-between">
          <strong>근력 운동</strong>
          <small>주 3회 목표</small>
        </div>
        <div className="up-chart">
          {weeks.map(([range, count], i) => (
            <button
              key={range}
              type="button"
              aria-label={range + ", " + count + "회"}
              aria-pressed={week === i}
              onClick={() => setWeek(i)}
            >
              <b>{count}회</b>
              <span>
                <i style={{ height: (count * 100) / 3 + "%" }} />
              </span>
              {range.slice(0, 5)}
            </button>
          ))}
        </div>
        <div className="up-between" aria-live="polite">
          <div>
            <strong>{date}</strong>
            <small>{n}회 실천 · 주 3회 목표</small>
          </div>
          <span className="up-tag">{week === 3 ? "진행 중" : n >= 3 ? "목표 달성" : "1회 부족"}</span>
        </div>
      </div>
      <small>예시에서 원하는 주를 눌러 기록을 비교해 보세요.</small>
    </>
  );
}
function RecapExample({ annual, poster = false }: { annual: boolean; poster?: boolean }) {
  return (
    <div className={"up-card" + (poster ? " up-poster" : "")}>
      {poster && (
        <div className="up-row">
          <Sparkles size={18} />
          별하루
        </div>
      )}
      {poster ? (
        <>
          <small>{annual ? "2025년" : "2026년 11월"}</small>
          <h3>{annual ? "한 해" : "한 달"}의 별빛</h3>
          <div className="rec-art" />
          <div className="up-growth">별빛 사슴　1단계 → 3단계</div>
        </>
      ) : (
        <div className="rec-art">
          <small>{annual ? "2025년" : "2026년"}</small>
          <h3>{annual ? "한 해" : "11월"}의 별빛</h3>
          <div>
            별빛 사슴
            <br />
            1단계 → <b>3단계</b>
          </div>
        </div>
      )}
      <div className="rec-metrics">
        {(annual ? [199, 700, 482] : [17, 61, 42]).map((n, i) => (
          <div key={i}>
            <strong>{n}</strong>
            {["일", "회", "점"][i]}
            <small>{["실천한 날", "총 실천", "모은 별빛"][i]}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

// Examples have only component-local state. Never read or edit a habit or a sealed report.
export function FeatureTour({ replay = false, onClose }: { replay?: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(replay ? 0 : -1);
  const [period, setPeriod] = useState(0);
  const [preview, setPreview] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const back = () => {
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
              const t = e.touches[0];
              start.current = { x: t.clientX, y: t.clientY };
            }}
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
                <RecapExample annual={!!period} poster />
                <small>예시 카드예요. 실제 기록에는 영향을 주지 않아요.</small>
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
                    <Choice labels={["월간 결산", "연간 결산"]} selected={period} change={setPeriod} />
                    <RecapExample annual={!!period} />
                    <button type="button" className="up-row" onClick={() => setPreview(true)}>
                      <ImageIcon size={18} />
                      결산 카드 미리보기
                    </button>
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
