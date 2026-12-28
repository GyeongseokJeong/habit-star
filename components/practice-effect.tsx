import React, { createContext, useContext, useEffect, useRef, useSyncExternalStore } from "react";
import { emblem, fit, sky } from "./effect-art";

export const effects = {
  basic: { name: "기본 별빛" },
  rain: { name: "별빛 소나기" },
  meteor: { name: "유성우" },
  petals: { name: "별꽃 개화" },
  aurora: { name: "오로라 물결" },
} as const;
export type EffectId = keyof typeof effects;
export type EffectChoice = { id: EffectId };
export const basicEffect: EffectChoice = { id: "basic" };
export const PracticeEffect = createContext<EffectChoice>(basicEffect);

// Android injects either a session-only trial or a verified Play inventory. Web has neither.
export type EffectStore = {
  play?: {
    label: (id: EffectId) => string;
    help: (id: EffectId) => string;
    busy: boolean;
    restore: () => void;
    restoreNotice: string;
  };
  owned: readonly EffectId[];
  active: EffectChoice;
  action: (choice: EffectChoice, onApplied: () => void, onBought: () => void) => React.ReactNode;
};

export const motionPreference = "(prefers-reduced-motion: reduce)";
function subscribe(notify: () => void) {
  const media = matchMedia(motionPreference);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}
export function useReducedMotion() {
  return useSyncExternalStore(
    subscribe,
    () => matchMedia(motionPreference).matches,
    () => false,
  );
}

export function EffectIcon({ id }: EffectChoice) {
  const ref = useRef<HTMLCanvasElement>(null);
  // A closed dialog has zero layout size until its parent calls showModal().
  useEffect(() => {
    const el = ref.current!;
    const size = new ResizeObserver(() => emblem(el, id));
    size.observe(el);
    return () => size.disconnect();
  }, [id]);
  return <canvas className="fx-icon" ref={ref} aria-hidden="true" />;
}

export function EffectLayer({ paused = false }: { paused?: boolean }) {
  const { id } = useContext(PracticeEffect);
  return id === "basic" ? null : <Sky id={id} paused={paused} />;
}

// Keep ambient drawing off the check animation's critical path and pause off screen.
function Sky({ id, paused }: EffectChoice & { paused: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();
  useEffect(() => {
    const el = ref.current!;
    let visible = true;
    let timer = 0;
    function paint() {
      clearTimeout(timer);
      if (!visible || document.hidden || paused) return;
      const frame = fit(el);
      if (frame && frame.w && frame.h) {
        sky(frame.c, frame.w, frame.h, id, still ? 1.28 : performance.now() / 1000);
        if (!still) timer = window.setTimeout(paint, 67);
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      paint();
    });
    const size = new ResizeObserver(paint);
    observer.observe(el);
    size.observe(el);
    document.addEventListener("visibilitychange", paint);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      size.disconnect();
      document.removeEventListener("visibilitychange", paint);
    };
  }, [id, still, paused]);
  return <canvas ref={ref} className="fx-sky" data-effect={id} aria-hidden="true" />;
}
