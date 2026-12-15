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
type Notice = { message: string; undo?: Undo };
export type Notify = (message: string, undo?: Undo) => void;

// One slot for saved, checked and undo feedback. Never carry a pending
// action over an account switch or a 05:00 day boundary.
export function useHomeNotice(identity: string) {
  const current = useRef(identity);
  current.current = identity;
  const [notice, setNotice] = useState<(Notice & { identity: string }) | null>(
    null,
  );
  const show = useCallback<Notify>(
    (message, undo) => {
      if (current.current === identity) setNotice({ message, undo, identity });
    },
    [identity],
  );
  useEffect(() => {
    if (!notice) return;
    if (notice.identity !== identity) {
      setNotice(null);
      return;
    }
    const timer = setTimeout(() => setNotice(null), notice.undo ? 7500 : 3500);
    return () => clearTimeout(timer);
  }, [notice, identity]);

  const dismissUndo = useCallback(() => {
    setNotice((previous) => previous?.undo ? null : previous);
  }, []);
  const active = notice?.identity === identity ? notice : null;
  const banner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = banner.current;
    if (!active?.undo || !el) return;
    // Avoid placing Undo over the next check, even on short screens.
    const place = () => {
      const bottom = window.innerHeight - el.offsetHeight - 32;
      const controls = document.querySelectorAll(
        ".daily-check, .wh-action, .wh-heading, .normal-done-toggle, .compact-done-toggle",
      );
      el.classList.toggle(
        "near-top",
        Array.from(controls).some((control) => {
          const rect = control.getBoundingClientRect();
          return rect.bottom > bottom && rect.top < window.innerHeight;
        }),
      );
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, { passive: true });
    const observer = new ResizeObserver(place);
    observer.observe(document.body);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place);
    };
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
