import {
  activityName,
  dayText,
  recordAction,
  splitMemo,
  recordWords,
  type RecordFeedback,
} from "@/lib/habits/detail-record";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  History,
  Lock,
  Pencil,
  MessageSquareText,
  SlidersHorizontal,
  Clock3,
  ChevronDown,
  Pin,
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

function Starlight({
  feedback,
  haptic,
  summary: s,
  title,
}: {
  feedback?: RecordFeedback;
  haptic?: () => Promise<void>;
  summary: DetailWeek;
  title: string;
}) {
  const unknown = s.cells.filter((v) => v === "unknown").length;
  const arc = useRef<SVGCircleElement>(null);
  const played = useRef<RecordFeedback | undefined>(undefined);

  // Only a successful, local sheet submission can trigger feedback. A fresh
  // snapshot (sync, navigation or widget refresh) must never replay it.
  useLayoutEffect(() => {
    if (!feedback || played.current === feedback) return;
    played.current = feedback;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (feedback.kind === "complete") {
      try {
        if (haptic) void haptic().catch(() => {});
        else navigator.vibrate?.(12);
      } catch {
        /* Haptics are optional, and the record is already saved. */
      }
    }
    if (!arc.current || !s.target || feedback.kind === "increment") return;
    const decrease = feedback.kind === "decrease";
    const frame = (count: number) => ({
      strokeDasharray: Math.min(100, (100 * count) / s.target) + " 100",
      opacity: count ? 1 : 0,
    });
    const motion = arc.current.animate?.(
      [
        frame(feedback.from),
        { opacity: 1, offset: decrease ? 0.9 : 0.06 },
        frame(feedback.to),
      ],
      {
        duration: decrease ? 375 : 600,
        delay: decrease ? 0 : 200,
        fill: "backwards",
        easing: "cubic-bezier(.33,0,.24,1)",
      },
    );
    return () => motion?.cancel();
  }, [feedback, haptic, s.target]);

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
            <circle
              ref={arc}
              opacity={s.count ? 1 : 0}
              cx="50"
              cy="50"
              r="44"
              stroke="var(--hd-gold)"
              pathLength="100"
              strokeDasharray={
                Math.min(100, ((s.count ?? 0) / s.target) * 100) + " 100"
              }
              strokeLinecap="round"
            />
          </svg>
        )}
        <span>
          <strong>{amount}</strong>
          {ring ? " / " + s.target + s.unit : s.count !== null ? s.unit : ""}
        </span>
      </div>
      <div className="hd-message">
        <small>
          {s.kind === "limit"
            ? s.label.replace("발생 기록", activityName(title) + " 기록")
            : s.label}
        </small>
        <strong>{s.message}</strong>
        {unknown > 0 && (
          <small className="hd-unknown">미확인 {unknown}일</small>
        )}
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

function SavedMemo({ memo, words }: { memo: string; words: string[] }) {
  const { body, tags } = splitMemo(memo, words);
  const ref = useRef<HTMLParagraphElement>(null);
  const [more, setMore] = useState(false);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || full) return;
    const measure = () => setMore(el.scrollHeight > el.clientHeight + 1);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, [body, full]);
  return (
    <div className="hd-saved">
      {tags.map((t) => (
        <span key={t}>#{t} </span>
      ))}
      {body && (
        <p ref={ref} data-full={full}>
          {body}
        </p>
      )}
      {more && (
        <button
          type="button"
          aria-expanded={full}
          onClick={() => setFull(!full)}
        >
          {full ? "접기" : "더 보기"}
          {full ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>
      )}
    </div>
  );
}

type Props = {
  feedback?: RecordFeedback;
  haptic?: () => Promise<void>;
  source: DetailSource;
  day: string;
  select: (day: string) => void;
  title: string;
  description?: string;
} & (
  | {
      readOnly?: false;
      pinned: boolean;
      pin: () => void;
      settings?: () => void;
      calendar?: () => void;
      memo?: string;
      active: boolean;
      allowed: boolean;
      edit: () => void;
    }
  | {
      readOnly: true;
      pinned?: never;
      pin?: never;
      settings?: never;
      calendar?: never;
      memo?: never;
      active?: never;
      allowed?: never;
      edit?: never;
    }
);

export function HabitDetail({
  feedback,
  haptic,
  readOnly,
  source,
  day,
  select,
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
  const result = feedback?.to === summary.count ? feedback : undefined;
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
  const week = item.weekly ? book.week(item.id, start, today) : undefined;
  const selected = summary.cells[days.indexOf(day)];
  const only =
    summary.kind === "goal" &&
    !!week &&
    week.count >= week.rule.n &&
    selected === 0;
  const action =
    summary.kind === "limit" && selected === 0
      ? "기록 수정"
      : recordAction(selected === "unknown" ? null : selected, !!memo, only);
  const nameLabel = (
    <span ref={name} className="hd-title" data-open={expanded}>
      {title}
    </span>
  );
  return (
    <div className="rv hd">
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
            <SlidersHorizontal size={18} />
          </button>
        )}
      </div>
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
          data-record-effect={result?.kind}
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
          <Starlight
            summary={summary}
            title={title}
            feedback={result}
            haptic={haptic}
          />
          <div className="rv-days">
            {days.map((d, i) => {
              const n = summary.cells[i];
              const text = dayText(n, title, week?.rule);
              const noted =
                !readOnly &&
                d <= today &&
                !!(item.weekly
                  ? week?.days[i]?.memo
                  : history[d]?.find((h) => h.id === item.id)?.memo);
              return (
                <button
                  key={d}
                  disabled={d > today}
                  data-done={typeof n === "number" && n > 0}
                  data-limit={summary.kind === "limit"}
                  data-zero={summary.kind === "limit" && n === 0}
                  aria-current={d === today ? "date" : undefined}
                  aria-pressed={day === d}
                  onClick={() => select(d)}
                  aria-label={
                    shortDate(d) +
                    " 기록 보기 · " +
                    (d === today ? "오늘 · " : "") +
                    (d > today ? "예정" : text) +
                    (noted ? " · 메모 있음" : "")
                  }
                >
                  {noted && (
                    <MessageSquareText
                      className="hd-note-mark"
                      aria-hidden="true"
                      size={11}
                    />
                  )}
                  {d === day && result?.kind === "complete" && (
                    <span aria-hidden="true" className="hd-sparkles">
                      <i />
                      <i />
                      <i />
                    </span>
                  )}
                  {weekday(d)}
                  <b>{+d.slice(-2)}</b>
                  <small>{text}</small>
                </button>
              );
            })}
          </div>
        </div>
        {!readOnly && (
          <>
            {allowed ? (
              <>
                <button
                  className="hd-edit"
                  aria-haspopup="dialog"
                  onClick={edit}
                >
                  {only ? (
                    <MessageSquareText size={16} />
                  ) : (
                    <Pencil size={16} />
                  )}
                  {day === today ? "오늘" : +day.slice(-2) + "일"} {action}
                </button>
                <small className="hd-deadline">
                  <Clock3 size={13} />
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
            {memo && (
              <SavedMemo
                key={day + memo}
                memo={memo}
                words={recordWords(title, week?.rule)}
              />
            )}
          </>
        )}
      </div>
      <div className="hd-actions">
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
