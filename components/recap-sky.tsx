import { useEffect, useState, type CSSProperties } from "react";
const stars = [
  [57, 160, 12],
  [102, 131, 8],
  [146, 146, 6],
  [179, 181, 11],
  [249, 161, 8],
  [281, 207, 14],
  [210, 229, 9],
];
const path = stars.map(([x, y]) => x + "," + y).join(" ") + " 179,181";
const dust = Array.from({ length: 152 }, (_, i) => {
  const x = (i * 137.508) % 360;
  return (
    <circle
      key={i}
      cx={x}
      cy={i % 2 ? (i * 79.3) % 370 : 230 - x * 0.48 + 28 * Math.sin(i * 5)}
      r={i % 11 === 0 ? 1 : 0.6}
      opacity={0.18 + (i % 6) * 0.08}
    />
  );
});

// Mount the live region before its first announcement, outside the busy preview.
export function RecapStatus({ children }: { children: string }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <span role="status" aria-atomic="true" className="sr-only">
      {mounted ? children : ""}
    </span>
  );
}

export function RecapSky({
  period,
  duration,
  children,
}: {
  period: string;
  duration: number | null;
  children?: React.ReactNode;
}) {
  const [paused, pause] = useState(false);
  useEffect(() => {
    const sync = () => pause(document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);
  return (
    <div
      className="rec-sky"
      data-paused={paused}
      data-out={duration ?? undefined}
      style={{ "--exit": duration + "ms" } as CSSProperties}
    >
      <svg viewBox="0 0 360 450" aria-hidden="true">
        <g fill="#fff3d9">{dust}</g>
        <path
          fill="#685684"
          opacity=".68"
          d="M0 384Q96 413 165 394T360 389V450H0Z"
        />
        <path fill="#413b66" d="M0 409Q85 378 203 411T360 399V450H0Z" />
        <path fill="#202341" d="M0 424Q82 397 176 425Q243 400 360 409V450H0Z" />
        <g className="rec-links">
          <polyline
            fill="none"
            stroke="#ece6ff44"
            strokeDasharray="2 5"
            points={path}
          />
          <polyline
            fill="none"
            stroke="#ffdd9b"
            pathLength="1"
            className="rec-thread"
            points={path}
          />
          {stars.map(([x, y, r], i) => (
            <g key={i} transform={`translate(${x} ${y})`}>
              <path
                style={{
                  animationDelay:
                    [700, 813, 918, 1030, 1140, 1250, 1385][i] + "ms",
                }}
                className="rec-spark"
                fill="#ffe4a6"
                d={`M0 -${r} Q1 -1 ${r * 0.8} 0 Q1 1 0 ${r} Q-1 1 -${r * 0.8} 0 Q-1 -1 0 -${r}`}
              />
            </g>
          ))}
        </g>
      </svg>
      <div className="rec-sky-caption">
        {children ??
          (period.length === 4 ? "한 해" : Number(period.slice(-2)) + "월") +
            "의 별빛을 모으고 있어요"}
      </div>
    </div>
  );
}
