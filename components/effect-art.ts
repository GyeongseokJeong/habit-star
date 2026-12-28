// V2.2 artwork. All coordinates are local CSS pixels relative to the check.
import type { EffectId } from "./practice-effect";
type Context = CanvasRenderingContext2D;
type Pattern = { n: number[]; light: boolean; compact: boolean };
const pi = Math.PI,
  tau = pi * 2,
  M = Math,
  { sin, cos, abs, pow } = M;
const sat = (x: number) => Math.max(0, Math.min(x, 1)),
  frac = (x: number) => x - M.floor(x),
  rand = (k: number) => frac(sin(k * 12.9898 + 44) * 43758.5453);
const ease = (x: number) => 1 - pow(1 - sat(x), 3),
  hump = (t: number) => sin(pi * sat(t)),
  fade = (t: number, up = 0.22, down = 0.62) => sat(t / up) * sat((1 - t) / (1 - down));
export const colors = {
  basic: "#d9c3ff",
  rain: "#cab3ff",
  meteor: "#ffd398",
  petals: "#ffb0cd",
  aurora: "#8cf4ed",
};
const lights = new Map<string, HTMLCanvasElement>();
function dot(c: Context, x: number, y: number, r: number, col: string, a = 1) {
  if (r <= 0 || a <= 0) return;
  c.globalAlpha = sat(a);
  c.fillStyle = col;
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fill();
}
function light(c: Context, x: number, y: number, r: number, col: string, a = 1, ratio = 1) {
  if (a < 0.005 || r < 0.1) return;
  if (!lights.has(col)) {
    const el = document.createElement("canvas");
    el.width = el.height = 96;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    const g = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    for (const [p, v] of [
      [0, "ff"],
      [0.13, "b0"],
      [0.33, "52"],
      [0.6, "1c"],
      [1, "00"],
    ] as const)
      g.addColorStop(p, col + v);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 96, 96);
    lights.set(col, el);
  }
  c.globalAlpha = sat(a);
  c.drawImage(lights.get(col)!, x - r, y - r * ratio, r * 2, r * 2 * ratio);
}
function star(c: Context, x: number, y: number, r: number, col: string, a = 1, ang = 0, s = 1) {
  if (a < 0.01 || r < 0.1) return;
  light(c, x, y, r * 2.4, col, a * 0.46);
  c.save();
  c.translate(x, y);
  c.rotate(ang);
  c.scale(r * 0.85, r * s);
  c.globalAlpha = sat(a);
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(0, -1);
  for (let i = 0; i < 4; i++) {
    c.quadraticCurveTo(0.085, -0.09, 1, 0);
    c.rotate(pi * 0.5);
  }
  c.closePath();
  c.fill();
  c.restore();
  dot(c, x, y, r * 0.16, "#fffdf0", a);
}
function line(
  c: Context,
  x: number,
  y: number,
  xx: number,
  yy: number,
  col: string | CanvasGradient,
  width: number,
  a: number,
) {
  c.globalAlpha = sat(a);
  c.strokeStyle = col;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(xx, yy);
  c.stroke();
}
// A flared core and a tapered, two-tone train.
function streak(c: Context, x: number, y: number, dx: number, dy: number, w: number, col: string, a: number) {
  if (a < 0.01) return;
  c.save();
  c.translate(x, y);
  c.rotate(M.atan2(dy, dx));
  const d = M.hypot(dx, dy),
    g = c.createLinearGradient(0, 0, d, 0);
  g.addColorStop(0, "#fff9d6");
  g.addColorStop(0.2, col);
  g.addColorStop(0.64, col + "73");
  g.addColorStop(1, col + "00");
  c.fillStyle = g;
  c.globalAlpha = sat(a);
  c.beginPath();
  c.moveTo(0, -w);
  c.lineTo(d, 0);
  c.lineTo(0, w);
  c.closePath();
  c.fill();
  light(c, d * 0.14, 0, d * 0.45, col, a * 0.4, 0.11);
  light(c, 0, 0, w * 8, col, a * 0.97);
  dot(c, 0, 0, w * 1.5, "#fff9d8", a);
  c.restore();
}
// Cubic outline, cleft tips, a folded vein, and alternating front/back hues.
function petal(c: Context, x: number, y: number, r: number, ang: number, face: number, a: number, hue = 0) {
  if (a < 0.01) return;
  c.save();
  c.globalAlpha = sat(a);
  c.translate(x, y);
  c.rotate(ang);
  c.scale(r * (0.18 + 0.82 * abs(face)), r);
  const g = c.createLinearGradient(-0.6, -0.7, 0.45, 0.85);
  if (hue > 1) {
    g.addColorStop(0, "#f8efff");
    g.addColorStop(0.47, "#e7bcff");
    g.addColorStop(1, "#a986ed");
  } else {
    g.addColorStop(0, face > 0 ? "#fff7ed" : "#ffd6eb");
    g.addColorStop(0.46, hue > 0.65 ? "#ffcccf" : "#ffb3cf");
    g.addColorStop(1, hue > 0.4 ? "#eb6697" : "#bd507e");
  }
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(0, 1);
  c.bezierCurveTo(-0.24, 0.72, -1.04, -0.14, -0.55, -0.82);
  c.quadraticCurveTo(-0.25, -1.1, 0, -0.69);
  c.quadraticCurveTo(0.19, -1.13, 0.54, -0.82);
  c.bezierCurveTo(1, -0.23, 0.48, 0.6, 0, 1);
  c.fill();
  c.fillStyle = "#fff7f055";
  c.beginPath();
  c.moveTo(0, 0.87);
  c.quadraticCurveTo(-0.95, -0.4, -0.17, -0.86);
  c.quadraticCurveTo(-0.52, -0.1, 0, 0.87);
  c.fill();
  c.beginPath();
  c.moveTo(0.01, 0.9);
  c.quadraticCurveTo(0.23, 0.3, 0.1, -0.48);
  c.strokeStyle = "#fff5ec88";
  c.lineWidth = 0.06;
  c.stroke();
  c.restore();
}
// A curved veil, drawn as a set of closely spaced filaments, not a rotating disc.
function silk(
  c: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  phase: number,
  a: number,
  mirror = 1,
  steps = 18,
) {
  if (a < 0.008 || w < 1) return;
  const g = c.createLinearGradient(x, y, x + w, y);
  for (const [u, k] of [
    [0, "#87e7ff00"],
    [0.16, "#bda6ff"],
    [0.43, "#679dff"],
    [0.7, "#59ffeb"],
    [0.91, "#b4fff3"],
    [1, "#7ad7ff00"],
  ] as const)
    g.addColorStop(u, k);
  c.strokeStyle = g;
  for (let k = 0; k < steps; k++) {
    const v = k / (steps - 1);
    c.beginPath();
    for (let i = 0; i <= 32; i++) {
      const u = i / 32,
        m = u * pi,
        taper = sin(m);
      const dy =
        taper * (sin(m * 2.05 + phase + v * 1.1) * 0.53 + sin(phase * 0.72 - m * 3) * 0.15 + v * 0.98 - 0.22);
      c.lineTo(x + w * u, y + mirror * h * dy);
    }
    c.lineWidth = k === 0 ? 1.15 : Math.max(0.9, h / 10);
    c.globalAlpha = sat(a * (k === 0 ? 0.8 : ((0.19 * 17) / (steps - 1)) * pow(1 - v, 1.8)));
    c.stroke();
  }
}
function oval(
  c: Context,
  x: number,
  y: number,
  rx: number,
  ry: number,
  tilt: number,
  col: string,
  a: number,
  w = 0.85,
) {
  c.globalAlpha = sat(a);
  c.strokeStyle = col;
  c.lineWidth = w;
  c.beginPath();
  c.ellipse(x, y, rx, ry, tilt, 0, tau);
  c.stroke();
}
export function fit(el: HTMLCanvasElement) {
  const w = el.clientWidth,
    h = el.clientHeight,
    d = Math.min(2, window.devicePixelRatio || 1),
    c = el.getContext("2d");
  if (!c) return;
  if (el.width !== Math.round(w * d) || el.height !== Math.round(h * d)) {
    el.width = Math.round(w * d);
    el.height = Math.round(h * d);
  }
  c.setTransform(d, 0, 0, d, 0, 0);
  c.clearRect(0, 0, w, h);
  c.globalCompositeOperation = "source-over";
  c.globalAlpha = 1;
  c.lineCap = "round";
  return { c, w, h };
}
export function emblem(el: HTMLCanvasElement, id: EffectId) {
  const frame = fit(el);
  if (!frame || !frame.w) return;
  const { c, w, h } = frame;
  c.scale(w / 56, h / 56);
  const tone = colors[id],
    shades = { basic: "#393259", rain: "#343267", meteor: "#513747", petals: "#573149", aurora: "#134858" };
  let g = c.createLinearGradient(4, 2, 48, 56);
  g.addColorStop(0, shades[id]);
  g.addColorStop(1, "#101328");
  c.fillStyle = g;
  c.fillRect(0, 0, 56, 56);
  light(c, 30, 31, 36, tone, 0.22);
  for (let i = 0; i < 24; i++)
    dot(c, rand(i) * 55, rand(i + 80) * 56, rand(i + 4) * 0.78, "#ffecff", 0.34 + 0.5 * rand(i + 3));
  if (id === "basic") {
    star(c, 24, 29, 14, "#e6d7ff", 1, 0, 1.08);
    star(c, 38, 16, 6, "#ffe5b2");
    star(c, 37, 38, 4, "#ede4ff");
  } else if (id === "rain") {
    for (const [x, y, r] of [
      [12, 28, 4],
      [27, 34, 9],
      [41, 20, 5.5],
      [40, 43, 3],
      [19, 12, 2.7],
    ]) {
      const f = c.createLinearGradient(x, 0, x, y);
      f.addColorStop(0, "#8473fa00");
      f.addColorStop(1, "#dfcbff");
      line(c, x, 1, x, y, f, 0.95, 0.85);
      star(c, x, y, r, "#e1d2ff", 1, 0, 1.3);
    }
  } else if (id === "meteor") {
    streak(c, 17, 37, 36, -30, 1.9, "#ffb764", 1);
    star(c, 17, 37, 7, "#ffedbc");
    streak(c, 13, 23, 23, -18, 0.87, "#ffcf8a", 0.88);
    streak(c, 34, 38, 21, -18, 0.96, "#fff2c5", 0.95);
  } else if (id === "petals") {
    for (let i = 0; i < 5; i++) {
      const a = (i * tau) / 5;
      petal(c, 24 + sin(a) * 8, 28 - cos(a) * 8, 9, a, 0.96, 1, i / 5);
    }
    dot(c, 24, 28, 2.6, "#ffe68c");
    petal(c, 42, 13, 5, 0.86, 0.86, 0.98);
    petal(c, 40, 42, 6, -1, 0.8, 0.98);
    star(c, 12, 12, 2, "#ffe5d6");
  } else {
    c.globalCompositeOperation = "lighter";
    silk(c, -6, 31, 70, 27, 2, 0.98, 1);
    silk(c, -7, 33, 72, 19, 0.16, 0.97, -1);
    star(c, 34, 14, 4, "#d4fffd");
  }
}
export function sky(c: Context, w: number, h: number, id: EffectId, t: number) {
  if (id === "basic") return;
  const s = w / 400;
  c.save();
  c.globalCompositeOperation = "lighter";
  for (let i = 0; i < 14; i++)
    dot(
      c,
      w * (0.41 + 0.57 * rand(i + 8)),
      h * rand(i + 16),
      s * (0.45 + rand(i + 3) * 0.55),
      "#fff1e8",
      0.26 + 0.25 * sin(t * 1.3 + i),
    );
  if (id === "rain") {
    for (let i = 0; i < 20; i++) {
      const p = frac(t / (4.6 + 2 * rand(i + 20)) + rand(i + 44)),
        x = w * (0.41 + 0.565 * rand(i + 51)),
        y = p * h,
        a = fade(p, 0.22, 0.72) * (0.6 + 0.2 * sin(t * 3 + i));
      const k = i % 3 === 0 ? "#fff0ce" : "#bdabff",
        r = s * (1.6 + rand(i + 16) * 3.6);
      line(c, x, y - s * 11, x, y, k, 0.75 * s, a * 0.45);
      star(c, x, y, r, k, a, 0, 1.22);
    }
  } else if (id === "meteor") {
    for (let i = 0; i < 6; i++) {
      const p = frac(t / 4.8 + i / 6 + 0.02),
        q = sat(p * 1.72),
        x = w * ([0.97, 0.71, 1.08, 0.87, 0.65, 1.05][i] - 0.235 * q),
        y = h * ([0.18, 0.01, 0.45, -0.15, 0.56, 0.63][i] + 0.39 * q);
      const a = fade(q, 0.15, 0.58) * 0.87,
        r = s * (i % 3 === 0 ? 1.44 : 0.89),
        l = s * (42 + 16 * (i % 3));
      streak(c, x, y, l, -l * 0.72, r, "#ffc075", a);
      star(c, x, y, 3 * s, "#fff3c5", a * 0.74);
    }
  } else if (id === "petals") {
    c.globalCompositeOperation = "source-over";
    for (let i = 0; i < 14; i++) {
      const p = frac(t / (6 + rand(i) * 2.4) + rand(i + 12)),
        x = w * (0.41 + 0.61 * rand(i + 12) - p * 0.12 + 0.046 * sin(7 * p + i)),
        y = p * h;
      petal(
        c,
        x,
        y,
        (3.8 + rand(i + 30) * 3.3) * s,
        2.5 * p + i * 0.6 + sin(p * 6 + i),
        cos(6 * p + i),
        0.76 * fade(p, 0.16, 0.76),
        rand(i + 5),
      );
    }
  } else {
    calmSky(c, w, h, t, 10);
  }
  c.restore();
}
function meteor(c: Context, t: number, plan: Pattern) {
  // Three curved approaches from the left into the check, then an asymmetric fan.
  for (let i = 0; i < 3; i++) {
    const p = (t - i * 0.07) / (0.36 + i * 0.015);
    if (p <= 0 || p >= 1.12) continue;
    const q = sat(p * p),
      d = [123, 91, 75][i],
      y0 = [-40, 33, -51][i] * (0.76 + 0.4 * plan.n[i]),
      x = -(1 - q) * d,
      y = y0 * (1 - q) * (1 - q);
    const a = fade(p / 1.12, 0.22, 0.85),
      col = ["#ffae56", "#ffcf79", "#fff4c5"][i];
    const g = c.createLinearGradient(x, y, x - d * 0.64, y);
    g.addColorStop(0, "#fff5d6");
    g.addColorStop(0.19, col);
    g.addColorStop(1, col + "00");
    for (let j = 0; j < 4; j++) {
      c.lineWidth = [10, 5, 2.4, 0.9][j] * (1 - i * 0.12);
      c.globalAlpha = a * [0.069, 0.22, 0.95, 0.96][j];
      c.strokeStyle = j === 3 ? "#fff7d7" : g;
      c.beginPath();
      c.moveTo(x, y);
      for (let k = 1; k <= 20; k++) {
        const u = q - k * 0.029;
        if (u < 0 || (j === 3 && k > 6)) break;
        c.lineTo(-(1 - u) * d, y0 * (1 - u) * (1 - u));
      }
      c.stroke();
    }
    light(c, x, y, 17, col, a);
    star(c, x, y, 6 - i, "#fff6d7", a);
  }
  const p = sat((t - 0.265) / 0.735),
    q = ease(p);
  light(c, 0, 0, 81, "#ffa740", 0.68 * fade(p, 0.15, 0.24), 0.71);
  light(c, -25, 0, 89, "#ffb659", 0.71 * fade(p, 0.15, 0.18), 0.048);
  oval(c, 0, 0, 20 + 35 * q, 20 + 21 * q, 0, "#ffda95", 0.64 * fade(p, 0.14, 0.17) * (1 - p));
  for (let i = 0; i < 32; i++) {
    const k = sat((p - rand(i + 11) * 0.22) / (0.62 + 0.18 * rand(i + 12))),
      theta = (rand(i + 1) - 0.5) * 3.5 + (plan.n[i + 3] - 0.5) * 0.44;
    const d = 15 + (22 + rand(i + 38) * 95) * ease(k),
      x = -cos(theta) * d,
      y = sin(theta) * d * 0.54 + 13 * k * k;
    const a = fade(k, 0.14, 0.27);
    if (i % 4 === 0) star(c, x, y, 2 + 4 * rand(i + 10), "#ffe3a2", a, 0.43 * k);
    else
      streak(
        c,
        x,
        y,
        cos(theta) * 11 * (1 - k),
        -sin(theta) * 7 * (1 - k),
        0.42 + rand(i + 76) * 0.59,
        "#ffbd69",
        a,
      );
  }
}
function aurora(c: Context, t: number, plan: Pattern) {
  const p = ease(t),
    a = fade(t, 0.24, 0.53),
    delta = plan.n[0] * 1.4 - 0.7,
    steps = 12;
  light(c, -43, 0, 95, "#41cad4", 0.44 * a, 0.44);
  light(c, -66, 8, 71, "#8262ff", 0.36 * a, 0.44);
  for (let i = 0; i < 3; i++) {
    const k = sat((t - i * 0.09) / 0.77),
      r = ease(k);
    oval(
      c,
      -28 * r,
      0,
      18 + 67 * r,
      15 + 12 * r,
      -0.22 + i * 0.22,
      ["#78fff3", "#77b5ff", "#b596ff"][i],
      0.64 * fade(k, 0.22, 0.3) * (1 - k),
      1.05,
    );
  }
  silk(c, -126 * p, -2, 126 * p + 25, 34, 6 * t + 0.8 + delta, a, 1, steps);
  silk(c, -143 * p, 5, 143 * p + 29, 36, 6 * t + 2.3 - delta * 0.7, a * 0.96, -1, steps);
  silk(c, -117 * p, 12, 117 * p + 31, 16, 8 * t - 1 + delta, a * 0.86, 1, steps);
  for (let i = 0; i < 20; i++) {
    const k = sat((t - rand(i + 12) * 0.39) / 0.58),
      x = 10 - (40 + rand(i + 23) * 90) * ease(k),
      y = 21 * sin(i + 7 * t) - 16 * k;
    star(c, x, y, rand(i + 3) * 2.5 + 0.7, i % 2 ? "#acfff4" : "#c3a8ff", hump(k), 0.12);
  }
}
function calmSky(c: Context, w: number, h: number, t: number, steps: number) {
  const k = t * 0.47;
  light(c, 0.81 * w, 0.13 * h, 0.39 * w, "#52cbdc", 0.14, 0.22);
  silk(c, 0.29 * w, 0.12 * h, 0.84 * w, 0.22 * h, k + 0.4, 0.68, 1, steps);
  silk(c, 0.34 * w, 0.18 * h, 0.73 * w, 0.17 * h, k + 2, 0.48, -1, steps);
  silk(c, 0.33 * w, 0.8 * h, 0.75 * w, 0.13 * h, k + 1.5, 0.47, 1, steps);
  silk(c, 0.42 * w, 0.82 * h, 0.6 * w, 0.15 * h, k - 1.25, 0.23, -1, steps);
}
const norm = (t: number, at: number, time: number) => sat((t - at) / time);
const smooth = (t: number) => t * t * (3 - 2 * t);
function meteorImpact(c: Context, t: number, plan: Pattern) {
  const u = norm(t, 0, 786);
  if (u < 1) meteor(c, u, plan);
  const q = norm(t, 218, 772),
    impact = fade(q, 0.095, 0.19);
  if (!q) return;
  light(c, 0, 0, 100, "#ff9b40", impact * 0.29, 0.064);
  star(c, -10, -8, 10 * impact, "#fff0bc", impact, -0.2 + q * 0.73, 0.91);
  for (let i = 0; i < 13; i++) {
    const p = norm(t, 258 + rand(i) * 92, 457 + rand(i + 8) * 172);
    const x = -14 - ease(p) * (18 + rand(i + 11) * 95),
      y = sin(6.5 * i + 0.93) * (7 + 27 * p) + 13 * p * p;
    star(c, x, y, 1.2 + 2 * rand(i), i % 3 ? "#ffae5e" : "#fff0a8", fade(p, 0.19, 0.29) * 0.85, p + 0.33);
  }
}
function tide(c: Context, t: number, plan: Pattern) {
  const u = norm(t, 0, 1080),
    v = 1 - pow(1 - u, 1.45),
    k = norm(t, 0, 720);
  aurora(c, v, plan);
  const a = fade(u, 0.19, 0.43) * 0.66;
  const theta = pi * (1.2 + k * 1.73);
  star(c, cos(theta) * 22 - 5, sin(theta) * 16, 4, "#91fff2", a, theta);
  silk(c, -157 * ease(k), -4 + 6 * sin(u * tau), 155 * ease(k) + 25, 24, 3.2 + u * 5.4, a * 0.58, -1, 12);
}
export const effectDuration = { basic: 650, rain: 1030, meteor: 950, petals: 994, aurora: 970 };
export function variation(seed = Math.random(), light = false, compact = false) {
  const n = Array.from({ length: 180 }, (_, i) => rand(17 + seed * 4903 + i * 1.7));
  return { n, light, compact };
}
function shower(c: Context, t: number, { n, light: day }: Pattern) {
  // Staggered lanes keep a curtain of smaller stars falling behind the curved ones.
  const base = day ? "#7950c8" : "#d2baff",
    gold = day ? "#c47812" : "#ffda83",
    ice = day ? "#6579d9" : "#c9e8ff";
  light(c, -64, -6, 94, base, 0.24 * hump(norm(t, 0, 850)), 0.36);
  for (let i = 0; i < 25; i++) {
    const j = i * 6,
      far = i >= 16,
      bind = i < 8,
      slot = (i * 5) % 8;
    const lag = (i % 4) * 51 + (i < 8 ? 0 : i < 16 ? 104 : 178) + n[j + 1] * 66;
    const start = lag + (far ? 0 : 14),
      dur = (bind ? 381 : 298) + n[j + 2] * 131;
    const u = (t - start) / dur;
    if (u <= 0 || u >= 1) continue;
    const col = i % 5 === 0 ? gold : i % 4 === 2 ? ice : base;
    const r = far ? 1.3 + 2 * n[j + 3] : 3.1 + 4 * n[j + 3];
    const x0 = -13 - (slot + 0.13 + 0.7 * n[j]) * 14.5;
    const y0 = -29 - n[j + 4] * 8,
      fall = 54 + n[j + 5] * 11;
    const curve = (p: number) => smooth(norm(p, 0.43, 0.57));
    const pos = (p: number) => {
      const m = bind ? curve(p) : 0;
      return [
        x0 + (-10 - x0) * m + 3.5 * sin(p * 3 + i) * (1 - m),
        y0 + fall * (0.54 * p + 0.46 * p * p) * (1 - m) + (-8 - y0) * m,
      ];
    };
    const [x, y] = pos(u),
      a = fade(u, 0.17, bind ? 0.86 : 0.67) * (far ? 0.75 : 1);
    if (!far) {
      for (let k = 1; k <= 5; k++) {
        const [lx, ly] = pos(sat(u - k * 0.036)),
          [hx, hy] = pos(sat(u - (k - 1) * 0.036));
        line(c, lx, ly, hx, hy, col, 1.28 - 0.15 * k, a * (6 - k) * 0.135);
      }
    }
    star(c, x, y, r * (0.5 + 0.55 * hump(u)), col, a, 0.12 * sin(5 * u + i), 1.39);
  }
  const arc = norm(t, 380, 417);
  oval(c, 0, 0, 13 + ease(arc) * 17, 12 + ease(arc) * 10, -0.4, base, 0.66 * hump(arc) * (1 - arc), 1);
  for (let i = 0; i < 13; i++) {
    const u = norm(t, 404 + 146 * n[i + 151], 285 + 137 * n[i + 160]);
    if (u === 0 || u === 1) continue;
    const x = -9 - (11 + n[i + 10] * 80) * ease(u),
      y = -5 - 4 * u * (1 - u) * (12 + 18 * n[i + 40]) + u * (12 + n[i + 6] * 16);
    star(c, x, y, 1.65 + 1.65 * n[i + 30], i % 3 ? base : gold, fade(u, 0.12, 0.36), u + i * 0.5, 1.17);
  }
  const u = norm(t, 455, 538),
    a = fade(u, 0.24, 0.39);
  light(c, -15, -11, 24, gold, a * 0.92);
  // Briefly concentrate the last light beside the check, leaving its tick legible.
  const focus = hump(norm(t, 490, 304));
  oval(c, 0, 0, 13 + 6 * focus, 13 + 6 * focus, 0, gold, 0.78 * focus, 1.25);
  star(
    c,
    -12 - 4 * ease(u),
    -8 - 6 * ease(u),
    2 + 8 * a + 2 * focus,
    day ? "#ce821e" : "#fff0b2",
    a,
    0.1 - u * 0.2,
    1.2,
  );
}
function blossom(c: Context, t: number, { n }: Pattern) {
  const open = ease(norm(t, 0, 193)),
    angle = n[0] * 0.44 - 0.22;
  const k = norm(t, 0, 834),
    phase = norm(t, 450, 278);
  light(c, -3, 0, 45, "#ff82b5", 0.48 * fade(k, 0.16, 0.56));
  for (let i = 0; i < 5; i++) {
    const phi = (i * tau) / 5 + angle + 0.32 * (open - 1) + 0.09 * k;
    const w = norm(t, 454 + i * 19 + n[i + 1] * 16, 340 + n[i + 9] * 85);
    const base = 7 + 10.5 * open + 1.3 * sin(open * pi);
    const x = sin(phi) * base - ease(w) * (25 + 64 * n[i + 21]) + 6 * sin(5 * w);
    const y = -cos(phi) * base - (15 + 8 * n[i + 3]) * sin(w * pi) + w * (18 + n[i + 13] * 14);
    const r = (3 + 9.1 * open) * (1 - w * 0.56),
      alpha = open * (1 - smooth(w));
    petal(c, x, y, r, phi + w * (1.5 + 2.9 * n[i + 34]), cos(w * (6 + i * 0.5)), alpha, i === 3 ? 1.1 : i / 5);
    const glint = norm(t, 121 + 49 * i, 212);
    star(c, sin(phi) * 25, -cos(phi) * 25, 3.6 * hump(glint), "#fff5e4", hump(glint), phi);
    const o = alpha * (1 - smooth(phase));
    for (let j = -1; j <= 1; j++) {
      const p = phi + 0.18 * j,
        d = 9 + open * 7.7,
        dx = sin(p) * d,
        dy = -cos(p) * d;
      line(c, 0, 0, dx, dy, "#ffce73", 0.63, o);
      dot(c, dx, dy, 1.08, "#fff1c5", o);
    }
  }
  for (let i = 0; i < 8; i++) {
    const u = norm(t, 350 + i * 29, 358 + 78 * n[i + 92]);
    if (u === 0 || u === 1) continue;
    const x = -14 - ease(u) * (35 + n[i + 58] * 76),
      y = sin(6 * u + i * 4.8) * 10 - (15 + n[i + 47] * 11) * sin(pi * u) + u * 21;
    petal(
      c,
      x,
      y * (i % 2 ? 1 : -0.85),
      4.6 + 2.1 * n[i + 71],
      n[i + 33] * tau + u * (i % 2 ? 4 : -4),
      cos(i + 6.5 * u),
      fade(u, 0.24, 0.48),
      i % 3 ? n[i + 3] : 1.14,
    );
    dot(c, x + 7, y - 5, 1.15, "#ffe3a7", hump(u) * 0.82);
  }
}
function veil(c: Context, t: number, p: Pattern) {
  const { n, light: day } = p,
    u = norm(t, 0, 945),
    a = fade(u, 0.1, 0.22);
  light(c, -4, -2, 43, day ? "#127eab" : "#53ffde", a * 0.53, 0.78);
  const phase = norm(t, 14, 289);
  oval(
    c,
    0,
    0,
    13 + ease(phase) * 9,
    13 + ease(phase) * 7,
    -0.34,
    day ? "#147d8b" : "#bcfff9",
    0.76 * hump(phase),
    1.05,
  );
  c.save();
  c.scale(1, (0.89 + n[1] * 0.17) * (n[2] > 0.5 ? -1 : 1));
  tide(c, 1080 * u, p);
  c.restore();
  if (day) {
    const f = fade(u, 0.18, 0.42);
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 28; j++) {
        const pt = (k: number) =>
          [-130 * ease(u) * k, 16 * sin(k * pi) * sin(k * 6.6 + 5 * u + n[0] + i * 2.2)] as const;
        line(c, ...pt(j / 28), ...pt((j + 1) / 28), i ? "#5936af" : "#04798a", 1.6, f * 0.76 * sin((j / 28) * pi));
      }
  }
  for (let i = 0; i < 3; i++) {
    const z = norm(t, 337 + i * 69, 402);
    star(
      c,
      -30 - 37 * i - 6 * ease(z),
      sin(6 * n[5 + i] + z * 1.7) * 14,
      2.6 + 2.4 * n[17 + i],
      day ? "#227eb8" : "#c6fff1",
      hump(z),
      z * 0.35,
      1.2,
    );
  }
}
export function drawCheck(c: Context, id: EffectId, t: number, room: number, p: Pattern) {
  if (id === "basic" || t >= effectDuration[id]) return;
  c.save();
  c.globalCompositeOperation = id === "petals" || p.light ? "source-over" : "lighter";
  const w = M.min(1.07, M.max(0.46, room / 134));
  if (id === "petals") {
    const s = p.compact ? 0.86 : 0.985;
    c.scale(M.min(s, M.max(0.82, w)), s);
    blossom(c, t, p);
  } else {
    c.scale(w, p.compact ? 0.73 : 0.91);
    if (id === "rain") shower(c, t, p);
    if (id === "meteor") {
      c.transform(1, (p.n[6] - 0.5) * 0.11, 0, 1, 0, 0);
      meteorImpact(c, t * 1.043, p);
    }
    if (id === "aurora") veil(c, t, p);
  }
  c.restore();
}
