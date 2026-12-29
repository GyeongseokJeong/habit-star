import { useContext } from "react";
import { PracticeEffect, type EffectId } from "./practice-effect";
import { playEffect, stopCheck } from "./effect-player";
export { stopCheck };
export const COMPLETION_HOLD_MS = 900;
export function completionDelay(feedbackMs: number, elapsedMs = 0) {
  return Math.max(COMPLETION_HOLD_MS - elapsedMs, feedbackMs);
}

// Centre the light on the check itself, even when the hero is scrolled away.
export function CheckSparkles() {
  const { id } = useContext(PracticeEffect);
  if (process.env.NEXT_PUBLIC_ANDROID_STORE !== "off" && id !== "basic") return <i className="fx-burst" data-effect={id} aria-hidden="true" />;
  return (
    <svg
      className="check-sparkles"
      width="28"
      height="56"
      viewBox="0 0 28 56"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M5 9Q6 18 13 19Q6 20 5 29Q4 20 -3 19Q4 18 5 9Z" />
      <path d="M19 1Q20 7 25 8Q20 9 19 15Q18 9 13 8Q18 7 19 1Z" />
      <path d="M8 32Q9 37 13 38Q9 39 8 44Q7 39 3 38Q7 37 8 32Z" />
    </svg>
  );
}

// The visual layer must never turn a successful record into a failed write.
export function playCheckSparkles(button: HTMLButtonElement) {
  stopCheck(button);
  const id = process.env.NEXT_PUBLIC_ANDROID_STORE === "off" ? "basic"
    : button.querySelector<HTMLElement>(".fx-burst")?.dataset.effect as EffectId | undefined;
  try {
    return playEffect(button, id ?? "basic");
  } catch {
    stopCheck(button);
    return 0;
  }
}
