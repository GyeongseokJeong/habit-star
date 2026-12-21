import { useCallback, useEffect, useState } from "react";
import { ChevronRight, Sparkles, ShieldCheck } from "lucide-react";
import type { WeeklyBook } from "@/lib/habits/weekly";
import { addCalendarDays as shift } from "@/lib/habits/record-day";
import { weekStart } from "@/lib/habits/weekly-policy";

export function useWeekWelcome(book: WeeklyBook, today: string, scope: string) {
  const start = today ? weekStart(today) : "";
  const previous = start ? shift(start, -7) : "";
  const past = previous ? book.weeks(previous, today) : [];
  const pending = past.filter(
    (w) => w.status === "pending" && !book.definition(w.habit, today)?.archived,
  ).length;
  const first =
    !past.length &&
    !Array.from(book.definitions.entries()).some(([id, history]) =>
      history.some(
        (d) =>
          d.day < start &&
          (d.rule ||
            (d.next?.rule &&
              d.next.from < start &&
              book.definition(id, d.next.from)?.rule)),
      ),
    );
  const key = "byeolharu:review:" + scope;
  const [seen, setSeen] = useState("");
  useEffect(() => {
    try {
      setSeen(localStorage.getItem(key) === previous ? key + previous : "");
    } catch {
      setSeen("");
    }
  }, [key, previous]);
  const mark = useCallback(() => {
    if (!previous) return;
    setSeen(key + previous);
    try {
      localStorage.setItem(key, previous);
    } catch {
      /* Keep the session state. */
    }
  }, [key, previous]);
  const announce =
    seen !== key + previous && past.some((w) => w.count > 0 || w.eligible);
  return { pending, first, mark, announce };
}

export function WeekNotice({
  pending,
  open,
}: {
  pending: number;
  open: () => void;
}) {
  return (
    <button className="wh-call wk-notice" onClick={open}>
      {pending ? <ShieldCheck size={18} /> : <Sparkles size={18} />}
      {pending
        ? `지난주 기록 ${pending}개 확인하기`
        : "지난주 기록이 완성됐어요"}
      <ChevronRight size={18} />
    </button>
  );
}

export function WeekWelcome({ start, art }: { start: string; art: string }) {
  const [, month, day] = shift(start, 7).split("-").map(Number);
  return (
    <div
      className="wk-hero"
      style={{
        backgroundImage: `linear-gradient(90deg,#171d30f2,#171d3099 50%,transparent),url("${art}")`,
      }}
    >
      <div>
        <h3>첫 별빛이 쌓이고 있어요</h3>
        <p>
          {month}월 {day}일 월요일에
          <br />첫 주를 함께 돌아봐요.
        </p>
      </div>
    </div>
  );
}
