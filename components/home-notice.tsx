"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Check } from "lucide-react";

type Undo = () => Promise<void>;
type Notice = { message: string; undo?: Undo; habit?: string };
export type Notify = (message: string, undo?: Undo, habit?: string) => void;

// One slot for saved, checked and undo feedback. Never carry a pending
// action over an account switch or a 05:00 day boundary.
export function useHomeNotice(identity: string, paused = false) {
  const current = useRef(identity);
  current.current = identity;
  const [notice, setNotice] = useState<(Notice & { identity: string }) | null>(
    null,
  );
  const show = useCallback<Notify>(
    (message, undo, habit) => {
      if (current.current === identity)
        setNotice({ message, undo, habit, identity });
    },
    [identity],
  );
  useEffect(() => {
    if (!notice) return;
    if (notice.identity !== identity) {
      setNotice(null);
      return;
    }
    if (paused) return;
    const timer = setTimeout(() => setNotice(null), notice.undo ? 4000 : 3500);
    return () => clearTimeout(timer);
  }, [notice, identity, paused]);

  const dismissUndo = useCallback(() => {
    setNotice((previous) => (previous?.undo ? null : previous));
  }, []);
  const active = notice?.identity === identity ? notice : null;
  const banner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!active?.undo || !active.habit || !banner.current) return;
    // Keep the tapped control and its feedback visible together. Don't
    // move the banner over the header, or chase the user while scrolling.
    const button = document.querySelector(
      `[data-home-record="${CSS.escape(active.habit)}"]`,
    );
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const top = banner.current.getBoundingClientRect().top;
    if (rect.top < window.innerHeight && rect.bottom > top - 10) {
      window.scrollBy({ top: rect.bottom - top + 12, behavior: "instant" });
    }
  }, [active]);
  const run = async () => {
    if (!active?.undo || current.current !== identity) return;
    setNotice(null);
    try {
      await active.undo();
    } catch {
      show("기록이 바뀌었어요. 다시 확인해 주세요.");
    }
  };
  const feedback = active && (
    <div
      ref={banner}
      className={active.undo ? "toast home-undo" : "toast"}
      role="status"
    >
      <span>
        <Check size={14} aria-hidden="true" />
      </span>
      <div className="home-notice-message">{active.message}</div>
      {active.undo && (
        <button type="button" onClick={run}>
          실행 취소
        </button>
      )}
    </div>
  );
  return { show, feedback, dismissUndo };
}
