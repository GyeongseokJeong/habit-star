import { useLayoutEffect, useRef } from "react";

// C-3 keeps both bars in document flow. Only their painted positions change,
// so swiping back and forth never changes the page height or scroll range.
export function useHomeScroll(enabled: boolean) {
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const home = root.current;
    if (!enabled || !home) return;
    const header = home.querySelector<HTMLElement>(".site-header");
    const bar = home.querySelector<HTMLElement>(".home-routine-bar");
    const intro = home.querySelector<HTMLElement>(".home-intro");
    if (!header || !bar || !intro) return;

    let frame = 0;
    let last = Math.max(0, window.scrollY);
    let travel = 0;
    let end = 1;
    let hidden = false;
    let pageHeight = home.offsetHeight;

    let opacity = "";
    const update = () => {
      frame = 0;
      const y = Math.max(0, window.scrollY);
      const delta = y - last;
      last = y;
      if (delta) travel = Math.sign(delta) === Math.sign(travel) ? travel + delta : delta;
      const next = y < 22 || travel < -6 ? false : y > 42 && travel > 12 ? true : hidden;
      if (next !== hidden) {
        hidden = next;
        home.toggleAttribute("data-header-away", hidden);
      }
      const progress = Math.min(1, y / end);
      const nextOpacity = String(1 - progress * progress);
      if (opacity !== nextOpacity) {
        opacity = nextOpacity;
        intro.style.setProperty("--intro-opacity", opacity);
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const measure = () => {
      const top = header.offsetHeight;
      home.style.setProperty("--home-top", top + "px");
      home.style.setProperty("--home-bar", bar.offsetHeight + "px");
      end = Math.max(1, intro.getBoundingClientRect().bottom + window.scrollY);
      // Scroll anchoring and clamping after a check or a filter change
      // are not a change of swipe direction.
      if (pageHeight !== home.offsetHeight) {
        pageHeight = home.offsetHeight;
        last = Math.max(0, window.scrollY);
        travel = 0;
      }
      schedule();
    };
    const observer = new ResizeObserver(measure);
    for (const element of [home, header, bar, intro]) observer.observe(element);
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      window.removeEventListener("scroll", schedule);
      observer.disconnect();
      cancelAnimationFrame(frame);
      home.removeAttribute("data-header-away");
      home.style.removeProperty("--home-top");
      home.style.removeProperty("--home-bar");
      intro.style.removeProperty("--intro-opacity");
    };
  }, [enabled]);

  // A pinned tab can be tapped hundreds of rows down. Start at the new
  // list, while keeping the artwork in place if it was still on screen.
  function resetList() {
    const section = root.current?.querySelector(".routine-section");
    if (!section) return;
    const offset = section.getBoundingClientRect().top;
    if (offset < 0) window.scrollBy(0, offset - (root.current?.querySelector<HTMLElement>(".site-header")?.offsetHeight ?? 0));
  }

  return { root, resetList };
}
