import { useRef } from "react";
import { dailyRange, pct } from "@/lib/habits/review";

export const shortDate = (d: string) => d.slice(5).replace("-", ".");
export const weekday = (d: string) =>
  "일월화수목금토"[new Date(d + "T12:00Z").getUTCDay()];
export function ReviewGraph({
  range,
  caption,
  selected,
  select,
}: {
  caption: string;
  range: ReturnType<typeof dailyRange>;
  selected: string;
  select: (day: string) => void;
}) {
  const columns = range.columns;
  const current = columns.find((c) => c.day === selected);
  const { completedCount: done, scheduledCount: total } = current ?? range;
  const drag = useRef({ x: 0, moved: false, day: "" });
  return (
    <div className="rv-row rv-graph">
      <div aria-live="polite">
        <b>
          {current ? shortDate(selected) + " " + weekday(selected) : caption}
        </b>
        <small>
          {total
            ? total + "회 중 " + done + "회"
            : current?.state === "rest"
              ? "예정 없음"
              : "미기록"}
        </small>
      </div>
      <div
        className="rv-cells"
        onPointerDown={(e) => {
          const i = Math.max(
            0,
            Math.min(
              6,
              Math.floor(
                ((e.clientX - e.currentTarget.getBoundingClientRect().left) *
                  7) /
                  e.currentTarget.clientWidth,
              ),
            ),
          );
          drag.current = { x: e.clientX, moved: false, day: columns[i].day };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (
            !e.currentTarget.hasPointerCapture(e.pointerId) ||
            (Math.abs(e.clientX - drag.current.x) < 5 && !drag.current.moved)
          )
            return;
          drag.current.moved = true;
          const i = Math.max(
            0,
            Math.min(
              6,
              Math.floor(
                ((e.clientX - e.currentTarget.getBoundingClientRect().left) *
                  7) /
                  e.currentTarget.clientWidth,
              ),
            ),
          );
          if (columns[i].future) return;
          if (drag.current.day !== columns[i].day) {
            drag.current.day = columns[i].day;
            navigator.vibrate?.(8);
          }
          select(columns[i].day);
        }}
        onPointerUp={() => {
          if (
            !drag.current.moved &&
            !columns.find((c) => c.day === drag.current.day)?.future
          )
            select(drag.current.day === selected ? "" : drag.current.day);
        }}
      >
        {columns.map((c) => (
          <button
            key={c.day}
            disabled={c.future}
            aria-pressed={selected === c.day}
            aria-label={
              shortDate(c.day) +
              " " +
              (c.future
                ? "예정"
                : c.scheduledCount
                  ? c.completedCount + "/" + c.scheduledCount
                  : c.state === "rest"
                    ? "예정 없음"
                    : "미기록")
            }
            onClick={(e) => {
              if (e.detail === 0) select(selected === c.day ? "" : c.day);
            }}
          >
            <span className="rv-track">
              <i style={{ height: c.percent + "%" }} />
            </span>
            <small>
              {weekday(c.day)}
              <br />
              {Number(c.day.slice(-2))}
            </small>
          </button>
        ))}
      </div>
      <strong>{pct(done, total)}</strong>
    </div>
  );
}
