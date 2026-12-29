import { colors, drawCheck, effectDuration, fit, variation } from "./effect-art";
import { motionPreference, type EffectId } from "./practice-effect";

// One run per control. Different rows can finish independently while scrolling.
const playing = new WeakMap<HTMLButtonElement, () => void>();
export function stopCheck(button: HTMLButtonElement) {
  playing.get(button)?.();
}

export function playEffect(button: HTMLButtonElement, id: EffectId) {
  const ring = button.querySelector<HTMLElement>(":scope > span");
  if (!ring || !button.animate) return 0;
  const media = matchMedia(motionPreference);
  if (media.matches || document.hidden || !button.isConnected) return 0;
  const animations: Animation[] = [];
  let frame = 0;
  let canvas: HTMLCanvasElement | undefined;
  function stop() {
    cancelAnimationFrame(frame);
    canvas?.remove();
    for (const animation of animations) animation.cancel();
    playing.delete(button);
    media.removeEventListener("change", stop);
    document.removeEventListener("visibilitychange", stop);
  }
  playing.set(button, stop);
  media.addEventListener("change", stop);
  document.addEventListener("visibilitychange", stop);

  if (process.env.NEXT_PUBLIC_ANDROID_STORE === "off" || id === "basic") {
    button.querySelectorAll(".check-sparkles path").forEach((star, i) => {
      animations.push(
        star.animate(
          [
            { opacity: 0, transform: "translate(4px, 3px) scale(.48)" },
            { opacity: 1, transform: "scale(1.08)", offset: 0.33 },
            { opacity: 0.88, transform: "translate(-1px, -1px) scale(.95)", offset: 0.58 },
            { opacity: 0, transform: "translate(-3px, -3px) scale(.65)" },
          ],
          { duration: 505, delay: [0, 95, 145][i], easing: "ease-in-out" },
        ),
      );
    });
    animations.push(
      ring.animate(
        [
          { transform: "scale(.9)" },
          { transform: "scale(1.12)", boxShadow: "0 0 12px 2px var(--gold)", offset: 0.38 },
          { transform: "scale(1)", boxShadow: "0 0 0 transparent" },
        ],
        { duration: 460, easing: "ease-out" },
      ),
    );
    animations[2].onfinish = stop;
    return effectDuration.basic;
  } else {
    const row = button.closest<HTMLElement>("article") ?? button;
    const compact = Boolean(button.closest(".compact-habit-card, .compact, .fx-compact"));
    const bounds = button.getBoundingClientRect();
    const rect = ring.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    // Measure actual glyphs, not the whole flex column. Never draw across a long title.
    let edge = row.getBoundingClientRect().left + 8;
    const range = document.createRange();
    for (const label of row.querySelectorAll(
      ".habit-copy h3, .habit-copy p, .card-meta-row, .compact-habit-title, .habit-sample-badge, .wh-title strong, .wh-count, .fx-label b, .fx-label small",
    )) {
      range.selectNodeContents(label);
      const limit = label.getBoundingClientRect().right;
      for (const line of range.getClientRects()) {
        if (line.bottom > cy - 33 && line.top < cy + 33) edge = Math.max(edge, Math.min(limit, line.right) + 3);
      }
    }
    const room = Math.max(20, Math.min(167, Math.floor(cx - edge)));
    const height = Math.min(compact ? 56 : 72, row.clientHeight + 6);
    canvas = document.createElement("canvas");
    canvas.className = "fx-spray";
    canvas.setAttribute("aria-hidden", "true");
    Object.assign(canvas.style, {
      width: room + Math.min(38, bounds.right - cx) + "px",
      height: height + "px",
      top: cy - bounds.top - button.clientTop - height / 2 + "px",
      left: cx - bounds.left - button.clientLeft - room + "px",
    });
    button.append(canvas);
    const surface = fit(canvas);
    if (!surface) {
      stop();
      return 0;
    }
    const { c, w, h } = surface;
    const plan = variation(Math.random(), !!button.closest(".light"), compact);
    const col = colors[id];
    const tint = { backgroundColor: col, color: "#20182d", borderColor: col };
    animations.push(
      ring.animate(
        [
          { ...tint, transform: "scale(.89)", boxShadow: "0 0 0 " + col + "00" },
          { ...tint, transform: "scale(1.08)", boxShadow: "0 0 9px 1px " + col + "90", offset: 0.12 },
          { ...tint, transform: "scale(1)", boxShadow: "0 0 12px 2px " + col + "68", offset: 0.74 },
          { transform: "scale(1)", boxShadow: "0 0 0 transparent" },
        ],
        { duration: 820 },
      ),
    );
    const start = performance.now();
    const length = effectDuration[id];
    function tick(now: number) {
      const elapsed = Math.max(0, now - start);
      if (!canvas?.isConnected || elapsed >= length) return stop();
      c.clearRect(0, 0, w, h);
      c.save();
      c.translate(room, h / 2);
      drawCheck(c, id, elapsed, room, plan);
      c.globalCompositeOperation = "destination-out";
      c.globalAlpha = 1;
      c.fillStyle = "#000";
      c.beginPath();
      c.arc(0, 0, compact ? 10 : 10.6, 0, Math.PI * 2);
      c.fill();
      c.restore();
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return length;
  }
}
