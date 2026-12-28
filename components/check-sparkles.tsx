import { useContext } from "react";
import { EffectLayer, PracticeEffect } from "./practice-effect";

// Centre the light on the check itself, even when the hero is scrolled away.
export function CheckSparkles() {
  const { id } = useContext(PracticeEffect);
  if (id !== "basic") return <EffectLayer burst />;
  return (
    <svg className="check-sparkles" width="28" height="56" viewBox="0 0 28 56" aria-hidden="true" focusable="false">
      <path d="M5 9Q6 18 13 19Q6 20 5 29Q4 20 -3 19Q4 18 5 9Z" />
      <path d="M19 1Q20 7 25 8Q20 9 19 15Q18 9 13 8Q18 7 19 1Z" />
      <path d="M8 32Q9 37 13 38Q9 39 8 44Q7 39 3 38Q7 37 8 32Z" />
    </svg>
  );
}

// Run only after a successful check. A cancellation, hydration or rerender
// must never start an effect. CSS hides the layer again after the last star.
export function playCheckSparkles(button: HTMLButtonElement) {
  if (!button.isConnected || document.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const layer = button.querySelector<SVGSVGElement>(".check-sparkles");
  const burst = button.querySelector<HTMLElement>(".fx-burst");
  if ((!layer && !burst) || !button.animate) return;
  burst?.getAnimations?.({ subtree: true }).forEach(animation => {
    animation.currentTime = 0;
    animation.play();
  });
  layer?.querySelectorAll("path").forEach((star, i) => {
    star.animate([
      { opacity: 0, transform: "translate(4px, 3px) scale(.48)" },
      { opacity: 1, transform: "scale(1.08)", offset: .33 },
      { opacity: .88, transform: "translate(-1px, -1px) scale(.95)", offset: .58 },
      { opacity: 0, transform: "translate(-3px, -3px) scale(.65)" },
    ], { duration: 505, delay: [0, 95, 145][i], easing: "ease-in-out" });
  });
  const ring = button.querySelector("span");
  ring?.animate([
    { transform: "scale(.9)" },
    { transform: "scale(1.12)", boxShadow: "0 0 12px 2px var(--gold)", offset: .38 },
    { transform: "scale(1)", boxShadow: "0 0 0 transparent" },
  ], { duration: 460, easing: "ease-out" });
}
