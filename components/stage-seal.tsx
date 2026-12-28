import { useId } from "react";
import { practiceLights } from "@/lib/constellation/practice-lights";

// Match object-fit: contain and the right-aligned focal point in both home layouts.
export function StageSeal({ collectionId }: { collectionId: string }) {
  const halo = useId();
  const lights = practiceLights(collectionId, 6);
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="stage-seal"
      viewBox="0 0 1950 850"
      preserveAspectRatio="xMaxYMid meet"
    >
      <defs>
        <radialGradient id={halo}>
          <stop stopColor="#fffbe1" />
          <stop offset=".29" stopColor="#ffe990" stopOpacity=".65" />
          <stop offset="1" stopColor="#ffeab2" stopOpacity="0" />
        </radialGradient>
      </defs>
      {collectionId === "whale" && (
        <g
          className="whale-core"
          transform="translate(1340 337) rotate(-26) scale(1 .56)"
        >
          <circle r="126" fill={`url(#${halo})`} opacity=".8" />
          <g fill="none" strokeLinecap="round">
            <ellipse
              rx="140"
              ry="85"
              stroke="#b9f5ff"
              strokeWidth="5"
              opacity=".65"
            />
            {[0, 180].map((deg) => (
              <path
                key={deg}
                transform={`rotate(${deg})`}
                d="M0 0 C30 38 90 -14 42 -43 S-94 -55 -132 41"
                stroke="#fff1be"
                strokeWidth="8"
                opacity=".9"
              />
            ))}
          </g>
          <circle r="22" fill="#fffef3" />
        </g>
      )}
      {lights
        .filter(
          (_, i) =>
            i === 2 || i === 5 || i === (collectionId === "deer" ? 3 : 0),
        )
        .map(([x, y, r], i) => (
          <g
            className="seal-glint"
            key={x}
            transform={`translate(${x} ${y}) scale(${r})`}
            style={{ animationDelay: -1.4 * i + "s" }}
          >
            <circle r="1.8" fill={`url(#${halo})`} />
            <path
              d="M0 -1.4Q.07 -.12 1 0Q.07 .12 0 1.4Q-.07 .12 -1 0Q-.07 -.12 0 -1.4Z"
              fill="#fffbe4"
            />
          </g>
        ))}
    </svg>
  );
}
