import { useId, useImperativeHandle, useRef, type Ref } from "react";
import { StageSeal } from "./stage-seal";
import { EffectLayer } from "./practice-effect";
import { practiceLights, pulseTiming } from "@/lib/constellation/practice-lights";
import { ArrowRight, ChevronRight } from "lucide-react";
import { getConstellationStage } from "@/lib/constellation/art";
import { collectionArt, DEFAULT_COLLECTION, type ConstellationCollection } from "@/lib/constellation/collections";

type ProgressLink = { count: number; total: number; open: () => void };

function ProgressRow({ daily, value, habits }: {
  daily?: boolean;
  value: ProgressLink;
  habits?: number;
}) {
  const { count, total, open } = value;
  const label = daily ? "오늘 전체" : total ? "이번 주 목표" : "이번 주 습관";
  return (
    <button type="button" className={daily ? "metric completion-metric" : "metric"} onClick={open}>
      <span className="metric-label">{label}<ChevronRight size={11} aria-hidden="true" /></span>
      <span className="metric-value">
        {total ? <>{count}<span>{daily ? "/ " : " / "}{total}</span></> : daily ? "—" : habits + "개"}
      </span>
      {total > 0 && <span aria-hidden="true" className="metric-track">
        <span style={{ width: Math.min(100, count * 100 / total) + "%" }} />
      </span>}
    </button>
  );
}

export function StarlitHero({
  daily,
  weekly,
  streak,
  pulseRef,
  compact,
  points,
  onViewConstellation,
  celebratedStage,
  collection = DEFAULT_COLLECTION,
}: {
  daily?: ProgressLink;
  weekly?: ProgressLink & { habits: number };
  streak: number;
  pulseRef?: Ref<() => void>;
  compact?: boolean;
  points?: number;
  onViewConstellation?: () => void;
  celebratedStage?: number | null;
  collection?: ConstellationCollection;
}) {
  const art = points === undefined ? null : collectionArt(collection, getConstellationStage(points).stage);

  const sky = useRef<SVGSVGElement>(null);
  const halo = useId();
  const lights = art ? practiceLights(collection.id, art.stage) : [];

  // An explicit successful local action drives a pulse. Hydration, sync,
  // rerenders and subsequent quick taps never rewind a running sequence.
  useImperativeHandle(pulseRef, () => () => {
    const layer = sky.current;
    if (!layer || celebratedStage || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = layer.getBoundingClientRect();
    if (!rect.height || rect.bottom <= 0 || rect.top >= window.innerHeight) return;
    if (!layer.getAnimations || layer.getAnimations({ subtree: true }).some(a => a.playState === "running" || a.pending)) return;
    layer.querySelectorAll("g").forEach((star, index) => {
      star.animate(
        [{ opacity: 0 }, { opacity: 0.98, offset: 0.42 }, { opacity: 0 }],
        pulseTiming(index, lights.length),
      );
    });
  });

  return (
    <section className="starlit-hero" data-final={art?.stage === 6 || undefined} aria-label="나의 별자리 미리보기">
      {art && onViewConstellation ? (
        <button
          type="button"
          className={`starlit-card${celebratedStage ? " starlit-card-celebrating" : ""}`}
          aria-label={`나의 별자리 STAGE ${art.stage} ${art.title} 열기${collection.id !== DEFAULT_COLLECTION.id ? ` · ${collection.label}` : ""}`}
          onClick={onViewConstellation}
        >
          <img
            className="starlit-art"
            src={art.homeSrc}
            alt=""
            width={art.homeWidth}
            height={art.homeHeight}
            fetchPriority="high"
          />
          {art.stage === 6 && <StageSeal collectionId={collection.id} />}
          {process.env.NEXT_PUBLIC_ANDROID_STORE !== "off" && !celebratedStage && <EffectLayer />}
          {lights.length > 0 && !celebratedStage && (
            <svg ref={sky} key={art.homeSrc} className="practice-lights" viewBox={`0 0 ${art.homeWidth} ${art.homeHeight}`}
              preserveAspectRatio="xMaxYMid meet" aria-hidden="true" focusable="false">
              <defs>
                <radialGradient id={halo}>
                  <stop stopColor="#fff2bd" stopOpacity=".94" />
                  <stop offset=".38" stopColor="#ffca7b" stopOpacity=".49" />
                  <stop offset="1" stopColor="#f5b970" stopOpacity="0" />
                </radialGradient>
              </defs>
              {lights.map(([x, y, radius]) => (
                <g key={x + ":" + y} transform={`translate(${x} ${y}) scale(${radius})`} opacity="0">
                  <circle r="1.9" fill={`url(#${halo})`} />
                  <path d="M0 -1Q.06 -.1 .77 0Q.06 .1 0 1Q-.06 .1 -.77 0Q-.06 -.1 0 -1Z" fill="#fff8cc" opacity=".84" />
                </g>
              ))}
            </svg>
          )}
          <span className="starlit-copy" aria-hidden="true">
            <span className="starlit-kicker">STAGE {art.stage}</span>
            <span className="starlit-title">
              {art.title}
              {!compact && <ChevronRight className="starlit-arrow" size={16} />}
            </span>
            {compact && <ArrowRight className="starlit-arrow" size={19} strokeWidth={1.7} />}
          </span>
        </button>
      ) : (
        <div className="starlit-card starlit-card-loading" role="status" aria-label="별자리 불러오는 중">
          <span className="starlit-copy">별자리를 불러오고 있어요</span>
        </div>
      )}
      <section className={compact ? "compact-metrics" : "metrics"} aria-label="오늘의 통계">
        {daily && <ProgressRow daily value={daily} />}
        {weekly && <ProgressRow value={weekly} habits={weekly.habits} />}
        {(!daily || !weekly) && <div className="metric">
          <span className="metric-label">연속 실천</span>
          <span className="metric-value">{streak}<span>일</span></span>
        </div>}
      </section>
      {celebratedStage ? (
        <span className="sr-only constellation-stage-celebration" role="status" aria-live="polite" aria-atomic="true">
          별자리가 한층 밝아졌어요 · STAGE {celebratedStage}
        </span>
      ) : null}
    </section>
  );
}
