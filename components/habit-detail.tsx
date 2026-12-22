import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  History,
  Lock,
  Pencil,
  Pin,
  RotateCcw,
  X,
} from "lucide-react";
import {
  describeWeek,
  type DetailSource,
  type DetailWeek,
} from "@/lib/habits/detail-week";
import { addCalendarDays as shift } from "@/lib/habits/record-day";
import { weekStart } from "@/lib/habits/weekly-policy";
import { dates } from "@/lib/habits/review";
import { shortDate, weekday } from "./review-graph";

function weekName(start: string, current: string) {
  const gap = Math.round((Date.parse(current) - Date.parse(start)) / 604800000);
  return gap === 0 ? "이번 주" : gap === 1 ? "지난주" : gap + "주 전";
}

function Starlight({ summary: s }: { summary: DetailWeek }) {
  const ring = s.kind !== "limit" && s.count !== null && s.target > 0;
  const amount = s.count === null ? "—" : s.count;
  return (
    <div
      className="hd-sky"
      data-limit={s.kind === "limit"}
      data-over={s.status === "초과"}
      aria-live="polite"
    >
      <svg
        className="hd-stars"
        viewBox="0 0 340 112"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          fill="currentColor"
          opacity=".07"
          d="M55 112 Q153 77 217 91 T345 53 V112Z"
        />
        <path
          fill="none"
          stroke="currentColor"
          strokeWidth=".8"
          opacity=".34"
          d="M54 116 C147 69 238 137 351 47 M78 115 C167 64 227 142 350 68"
        />
        {[
          [13, 20],
          [104, 17],
          [113, 92],
          [156, 9],
          [181, 94],
          [214, 13],
          [240, 80],
          [264, 54],
          [297, 88],
          [313, 31],
          [325, 69],
          [286, 14],
          [262, 101],
          [39, 98],
          [231, 29],
        ].map(([x, y]) => (
          <circle
            key={x}
            cx={x}
            cy={y}
            r=".92"
            fill="currentColor"
            opacity=".55"
          />
        ))}
        <path
          fill="var(--hd-gold)"
          d="M294 28 Q295 38 302 38 Q295 39 294 48 Q293 39 286 38 Q293 38 294 28 M316 15 L317 19 L320 20 L317 21 L316 25 L315 21 L312 20 L315 19Z"
        />
        <path
          fill="currentColor"
          d="M311 50 L312 54 L315 55 L312 56 L311 60 L310 56 L307 55 L310 54Z"
        />
      </svg>
      <div
        className="hd-metric"
        data-ring={ring}
        aria-label={
          ring ? s.target + s.unit + " 중 " + s.count + s.unit : undefined
        }
      >
        {ring && (
          <svg
            viewBox="0 0 100 100"
            aria-hidden="true"
            fill="none"
            strokeWidth="6.5"
          >
            <circle cx="50" cy="50" r="44" stroke="var(--hd-track)" />
            {!!s.count && (
              <circle
                cx="50"
                cy="50"
                r="44"
                stroke="var(--hd-gold)"
                pathLength="100"
                strokeDasharray={
                  Math.min(100, (s.count / s.target) * 100) + " 100"
                }
                strokeLinecap="round"
              />
            )}
          </svg>
        )}
        <span>
          <strong>{amount}</strong>
          {ring ? " / " + s.target + s.unit : s.count !== null ? s.unit : ""}
        </span>
      </div>
      <div className="hd-message">
        <small>{s.label}</small>
        <strong>{s.message}</strong>
      </div>
    </div>
  );
}
function WeekSheet({
  source,
  current,
  first,
  selected,
  close,
  jump,
}: {
  source: DetailSource;
  current: string;
  first: string;
  selected: string;
  close: () => void;
  jump: (start: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const y = useRef<number | null>(null);
  const [end, setEnd] = useState(current);
  const rows = [0, 1, 2, 3]
    .map((i) => shift(end, -7 * i))
    .filter((d) => d >= first)
    .map((d) => describeWeek(source, d));
  const earlier = shift(end, -28) >= first;
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className="rv-sheet hd-history"
      ref={ref}
      aria-label="주별 기록"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right)
            close();
        }
      }}
    >
      <div
        className="hd-drag"
        aria-hidden="true"
        onTouchStart={(e) => (y.current = e.touches[0].clientY)}
        onTouchEnd={(e) => {
          if (
            y.current !== null &&
            e.changedTouches[0].clientY - y.current > 40
          )
            close();
          y.current = null;
        }}
      />
      <div className="modal-top">
        <h2>
          <History size={18} />
          {end === current ? "최근 " + rows.length + "주" : "이전 기록"}
        </h2>
        <button onClick={close} aria-label="닫기">
          <X size={20} />
        </button>
      </div>
      <p>
        {source.item.title} ·{" "}
        {source.item.weekly ? "주별 기록" : "주별 실천 일수"}
      </p>
      <div aria-live="polite">
        {rows.map((r) => (
          <button
            className="hd-week"
            key={r.start}
            aria-pressed={selected === r.start}
            onClick={() => {
              jump(r.start);
              close();
            }}
          >
            <span>
              <b>{weekName(r.start, current)}</b>
              <small>
                {shortDate(r.start)} – {shortDate(shift(r.start, 6))}
              </small>
            </span>
            <b>
              {r.count === null ? "—" : r.count + " / " + r.target + r.unit}
            </b>
            <span data-state={r.status}>{r.status}</span>
            <ChevronRight size={15} />
          </button>
        ))}
      </div>
      {(earlier || end !== current) && (
        <div className="hd-pages">
          <button
            aria-label="이전 4주"
            disabled={!earlier}
            onClick={() => setEnd(shift(end, -28))}
          >
            <ChevronLeft size={16} />
            이전 4주
          </button>
          <button
            aria-label="다음 4주"
            disabled={end === current}
            onClick={() => setEnd(shift(end, 28))}
          >
            다음 4주
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </dialog>
  );
}

type Props = {
  source: DetailSource;
  day: string;
  select: (day: string) => void;
  inline?: ReactNode;
  title: string;
  description?: string;
} & ({
  readOnly?: false;
  pinned: boolean;
  pin: () => void;
  settings?: () => void;
  calendar?: () => void;
  memo?: string;
  active: boolean;
  allowed: boolean;
  edit: () => void;
} | {
  readOnly: true;
  pinned?: never;
  pin?: never;
  settings?: never;
  calendar?: never;
  memo?: never;
  active?: never;
  allowed?: never;
  edit?: never;
});

export function HabitDetail({
  readOnly,
  source,
  day,
  select,
  inline,
  pinned,
  pin,
  title,
  description,
  settings,
  calendar,
  memo,
  active,
  allowed,
  edit,
}: Props) {
  const { item, today, history, book } = source;
  const [show, open] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const [expanded, expand] = useState(false);
  const [clipped, clip] = useState(false);
  const name = useRef<HTMLSpanElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const start = weekStart(day),
    current = weekStart(today);
  const days = dates(start);
  const summary = describeWeek(source, start);
  const first = useMemo(() => {
    let min = today;
    if (item.weekly) {
      for (const def of book.definitions.get(item.id) ?? [])
        if (def.day < min) min = def.day;
    } else {
      for (const d of Object.keys(history))
        if (d < min && history[d]?.some((h) => h.id === item.id)) min = d;
    }
    return weekStart(min);
  }, [item.weekly, item.id, history, book, today]);
  useEffect(() => {
    const el = name.current;
    if (!el || expanded) return;
    const measure = () => clip(el.scrollHeight > el.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, [expanded, title, clipped]);
  const jump = (next: string) =>
    select(next === current ? today : shift(next, 6));
  const prev = start > (readOnly ? first : shift(current, -728));
  const pinButton = !readOnly && (
    <button
      aria-label={pinned ? "상단 고정 해제" : "상단에 고정"}
      aria-pressed={pinned}
      onClick={pin}
    >
      <Pin size={18} fill={pinned ? "currentColor" : "none"} />
    </button>
  );
  const weeks = [0, 1, 2, 3].filter(
    (n) => shift(current, -7 * n) >= first,
  ).length;
  const canLog = summary.cells[days.indexOf(day)] === "unknown";
  const nameLabel = (
    <span ref={name} className="hd-title" data-open={expanded}>
      {title}
    </span>
  );
  return (
    <div className="rv hd">
      {!inline && (
        <div className="rv-item">
          <span>{item.icon}</span>
          <div>
            <h2>
              {clipped || expanded ? (
                <button
                  className="hd-expand"
                  aria-expanded={expanded}
                  onClick={() => expand(!expanded)}
                >
                  {nameLabel}
                </button>
              ) : (
                nameLabel
              )}
            </h2>
            <small>{description}</small>
          </div>
          {pinButton}
          {settings && (
            <button aria-label="습관 설정" onClick={settings}>
              <Pencil size={18} />
            </button>
          )}
        </div>
      )}
      <div className="rv-panel hd-panel">
        <div className="rv-period">
          <button
            aria-label="이전 주"
            disabled={!prev}
            onClick={() => jump(shift(start, -7))}
          >
            <ChevronLeft size={18} />
          </button>
          <div>
            <b>{weekName(start, current)}</b>{" "}
            <small>
              {shortDate(start)} – {shortDate(days[6])}
            </small>
          </div>
          <button
            aria-label="다음 주"
            disabled={start >= current}
            onClick={() => jump(shift(start, 7))}
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <div
          className="hd-swipe"
          onTouchStart={(e) => {
            const t = e.touches[0];
            touch.current =
              e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
          }}
          onTouchCancel={() => (touch.current = null)}
          onTouchEnd={(e) => {
            if (!touch.current) return;
            const t = e.changedTouches[0],
              dx = t.clientX - touch.current.x,
              dy = t.clientY - touch.current.y;
            touch.current = null;
            if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
            if (dx > 0 ? prev : start < current) {
              if (e.cancelable) e.preventDefault();
              jump(shift(start, dx > 0 ? -7 : 7));
            }
          }}
        >
          <Starlight summary={summary} />
          <div className="rv-days">
            {days.map((d, i) => {
              const n = summary.cells[i];
              const text =
                n == null
                  ? "—"
                  : n === "unknown"
                    ? "미확인"
                    : item.weekly
                      ? n + "회"
                      : n
                        ? "완료"
                        : "미완료";
              return (
                <button
                  key={d}
                  disabled={d > today}
                  data-done={typeof n === "number" && n > 0}
                  data-limit={summary.kind === "limit"}
                  aria-current={d === today ? "date" : undefined}
                  aria-pressed={day === d}
                  onClick={() => select(d)}
                  aria-label={
                    shortDate(d) +
                    " 기록 보기 · " +
                    (d === today ? "오늘 · " : "") +
                    (d > today ? "예정" : text)
                  }
                >
                  {weekday(d)}
                  <b>{+d.slice(-2)}</b>
                  <small>{text}</small>
                </button>
              );
            })}
          </div>
        </div>
        {!readOnly && !(inline && day === today) && (
          <>
            {memo && <p className="hd-memo">{memo}</p>}
            {allowed ? (
              <>
                <button className="hd-edit" onClick={edit}>
                  <Pencil size={15} />
                  {+day.slice(-2)}일 {canLog ? "기록하기" : "기록 수정"}
                </button>
                <small className="hd-deadline">
                  {shortDate(shift(day, 2))} 오전 5시까지 수정 가능
                </small>
              </>
            ) : (
              <p className="hd-locked">
                <Lock size={14} />
                {active
                  ? "수정 기간이 지났어요"
                  : "이날은 예정된 기록이 없어요"}
              </p>
            )}
          </>
        )}
      </div>
      <div className="hd-actions">
        {inline && pinButton}
        {inline && start !== current && (
          <button onClick={() => jump(current)}>
            <RotateCcw size={14} />
            이번 주
          </button>
        )}
        {weeks > 1 && (
          <button
            ref={opener}
            onClick={() => open(true)}
            aria-haspopup="dialog"
          >
            <History size={16} />
            최근 {weeks}주<ChevronUp size={14} />
          </button>
        )}
        {calendar && (
          <button onClick={calendar}>
            <CalendarDays size={16} />
            달력에서 보기
          </button>
        )}
      </div>
      {show && (
        <WeekSheet
          source={source}
          current={current}
          selected={start}
          first={first}
          close={() => {
            open(false);
            requestAnimationFrame(() =>
              opener.current?.focus({ preventScroll: true }),
            );
          }}
          jump={jump}
        />
      )}
    </div>
  );
}
