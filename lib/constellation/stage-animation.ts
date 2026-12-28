// V2.4.1. Paint on a transparent layer, never on the collection or export image.
// All timings are elapsed milliseconds. A single final frame supports skip and reduced motion.
import type { ConstellationStageNumber } from "./art";
type Brush = CanvasRenderingContext2D;
type Point = [number, number];
type Trace = [number, number, number[][]];
type Scene = { image: HTMLImageElement; shadowMask?: HTMLCanvasElement };
const clamp = (x: number) => Math.min(1, Math.max(0, x)),
  pct = (p: number, a: number, b: number) => clamp((p - a) / (b - a)),
  out = (x: number) => 1 - (1 - x) ** 3,
  pulse = (x: number) => Math.sin(clamp(x) * Math.PI);
const smooth = (x: number) => x * x * (3 - 2 * x),
  ease = (t: number, a: number, b: number) => smooth(pct(t, a, b)),
  tau = Math.PI * 2;
const honey = "#ffe0a2",
  lavender = "#c0a9ff",
  skyGold = "#ffd586",
  frost = "#effaff";
const colors: Record<string, string> = {
  deer: "#d8bcff",
  whale: "#8aeaff",
  worldtree: "#86f5ca",
};
const route3: Record<string, Point[]> = {
  deer: [
    [46, 224],
    [62, 194],
    [83, 169],
    [103, 157],
    [126, 154],
    [138, 122],
    [122, 107],
    [110, 99],
    [137, 94],
    [145, 84],
    [143, 72],
  ],
  whale: [
    [20, 184],
    [48, 190],
    [78, 186],
    [103, 172],
    [123, 158],
    [140, 144],
    [159, 131],
    [182, 128],
    [175, 144],
    [151, 168],
    [132, 197],
  ],
  worldtree: [
    [101, 227],
    [94, 212],
    [99, 193],
    [108, 183],
    [107, 169],
    [97, 158],
    [85, 154],
    [72, 146],
    [96, 151],
    [107, 165],
    [114, 149],
    [131, 142],
    [140, 129],
  ],
};
function star(
  ctx: Brush,
  x: number,
  y: number,
  r: number,
  alpha: number,
  color = "#ffe5a5",
) {
  if (alpha < 0.001 || r < 0.03) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha);
  ctx.translate(x, y);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 3.3);
  g.addColorStop(0, color + "ca");
  g.addColorStop(0.38, color + "42");
  g.addColorStop(1, color + "00");
  ctx.fillStyle = g;
  ctx.fillRect(-r * 3.3, -r * 3.3, r * 6.6, r * 6.6);
  ctx.scale(0.78 * r, r);
  ctx.fillStyle = "#fff9dd";
  ctx.beginPath();
  ctx.moveTo(0, -1.1);
  ctx.bezierCurveTo(0.06, -0.14, 0.2, -0.06, 1, 0);
  ctx.bezierCurveTo(0.14, 0.07, 0.08, 0.18, 0, 1.1);
  ctx.bezierCurveTo(-0.07, 0.2, -0.18, 0.06, -1, 0);
  ctx.bezierCurveTo(-0.18, -0.05, -0.07, -0.15, 0, -1.1);
  ctx.fill();
  ctx.restore();
}
function ellipse(
  ctx: Brush,
  x: number,
  y: number,
  rx: number,
  ry: number,
  angle: number,
  opacity: number,
  color: string,
  thickness = 1,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, rx * 0.71, 0, 0, rx * 1.2);
  g.addColorStop(0, color + "00");
  g.addColorStop(0.56, color + "88");
  g.addColorStop(1, color + "00");
  ctx.globalAlpha = opacity;
  ctx.fillStyle = g;
  ctx.fillRect(-rx * 1.21, -rx * 1.21, 2.42 * rx, 2.42 * rx);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = thickness;
  ctx.globalAlpha = opacity;
  ctx.stroke();
  ctx.restore();
}
function aura(
  g: Brush,
  x: number,
  y: number,
  r: number,
  color: string,
  amount: number,
) {
  if (amount <= 0 || r <= 0) return;
  g.save();
  g.globalAlpha = clamp(amount);
  const a = g.createRadialGradient(x, y, 0, x, y, r);
  a.addColorStop(0, "#fffbd6");
  a.addColorStop(0.18, color + "db");
  a.addColorStop(0.5, color + "55");
  a.addColorStop(1, color + "00");
  g.fillStyle = a;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}
function lineTrail(g: Brush, points: Point[], z: number, ink: string) {
  const count = points.length,
    progress = ease(z, 0, 0.74) * (count - 1),
    fade = 1 - ease(z, 0.74, 1);
  if (!fade) return;
  const i = Math.min(count - 2, Math.floor(progress)),
    a = points[i],
    b = points[i + 1];
  const x = a[0] + (b[0] - a[0]) * (progress - i),
    y = a[1] + (b[1] - a[1]) * (progress - i);
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  g.beginPath();
  g.moveTo(...points[0]);
  for (let j = 1; j <= i; j++) g.lineTo(...points[j]);
  g.lineTo(x, y);
  for (const [w, c, k] of [
    [5, ink, 0.17],
    [2, ink, 0.67],
    [0.83, "#ffffff", 1],
  ] as const) {
    g.globalAlpha = fade * k;
    g.strokeStyle = c;
    g.lineWidth = w;
    g.stroke();
  }
  g.restore();
  for (let j = 0; j <= i; j++) {
    const shine = pulse((progress - j) * 0.55);
    star(
      g,
      ...points[j],
      j % 2 ? 2.6 + 3 * shine : 3.6 + 4 * shine,
      fade * (0.6 + 0.4 * shine),
      ink,
    );
  }
  star(g, x, y, 6.8, fade, ink);
}
function silver(g: Brush, p: number, ink: string) {
  const z = ease(p, 0.02, 0.94),
    power = pulse(z) ** 0.48;
  for (let j = 0; j < 2; j++) {
    const a = (z * 0.93 + j * 0.5) * tau - 0.86;
    g.save();
    g.translate(105, 146);
    g.rotate(-0.39);
    for (let k = 44; k >= 0; k--) {
      const u = a - k * 0.034,
        r = 1 - k / 45,
        x = 91 * Math.cos(u),
        y = 52 * Math.sin(u);
      g.globalAlpha = power * r;
      g.beginPath();
      g.ellipse(0, 0, 91, 52, 0, u - 0.037, u);
      g.lineWidth = 4 * r + 0.18;
      g.strokeStyle = ink + "6a";
      g.stroke();
      g.lineWidth = 1.1 * r + 0.16;
      g.strokeStyle = frost;
      g.stroke();
      if (k % 6 === 2)
        star(
          g,
          x,
          y + (k % 4 ? 1 : -1) * Math.sin(k * 9) * 6,
          2.2 * r,
          power * r,
          ink,
        );
    }
    star(g, 91 * Math.cos(a), 52 * Math.sin(a), 7.5 * power, power, ink);
    g.restore();
  }
  const w = pct(p, 0.39, 1);
  if (w > 0 && w < 1)
    ellipse(
      g,
      105,
      213,
      5 + 98 * out(w),
      1 + 16 * out(w),
      -0.04,
      pulse(w) * 0.62,
      ink,
      0.86,
    );
  aura(g, 105, 153, 73, ink, pulse(w) * 0.22);
  for (let i = 0; i < 21; i++) {
    const a = i * 2.4,
      r = 61 + ((i * 5.5) % 40),
      q = pct(p, 0.055 + ((i * 7) % 23) * 0.019, 0.48 + ((i * 7) % 23) * 0.022);
    star(
      g,
      105 + Math.cos(a) * r,
      151 + Math.sin(a) * r * 0.81 - 9 * q,
      1.9 + (i % 5),
      pulse(q) ** 1.2,
      i % 2 ? ink : frost,
    );
  }
}
function backdrop(item: Scene) {
  const mask = document.createElement("canvas");
  mask.width = 210;
  mask.height = 315;
  const g = mask.getContext("2d", { willReadFrequently: true });
  if (!g || !item.image.naturalWidth) return mask;
  try {
    g.drawImage(item.image, 0, 0, 210, 315);
    const img = g.getImageData(0, 0, 210, 315),
      data = img.data;
    for (let i = 0; i < data.length; i += 4) {
      const x = (i / 4) % 210,
        y = Math.floor(i / 840);
      const center = 1 - clamp(Math.hypot((x - 105) / 83, (y - 142) / 113));
      const l = data[i] * 0.32 + data[i + 1] * 0.52 + data[i + 2] * 0.16;
      data[i + 3] = Math.round(255 * clamp(ease(l, 49, 156) + center * 0.82));
    }
    g.putImageData(img, 0, 0);
  } catch (e) {
    g.clearRect(0, 0, 210, 315);
  }
  return mask;
}
function goldenOrbit(item: Scene, g: Brush, t: number) {
  if (t <= 1800) return;
  const q = ease(t, 1800, 2400),
    presence = ease(t, 1800, 2000) * (1 - 0.51 * ease(t, 2340, 2940));
  if (!item.shadowMask) item.shadowMask = backdrop(item);
  const size = 0.46 + 0.54 * out(q),
    r = 99 * size,
    ry = (67 + 7 * q) * size;
  g.save();
  g.translate(105, 142);
  g.rotate(-0.32);
  g.globalAlpha = presence;
  g.lineCap = "round";
  for (const [w, color, rad] of [
    [13, "#ff982617", 1],
    [7, "#ffa42c2c", 1],
    [3, "#ffc76799", 1],
    [1.1, "#fff6bf", 1],
    [0.42, "#ffd170", 0.945],
    [0.34, "#fff6cd", 1.055],
  ] as const) {
    g.beginPath();
    g.ellipse(0, 0, r * rad, ry * rad, 0, 0, tau);
    g.strokeStyle = color;
    g.lineWidth = w;
    g.stroke();
  }
  for (let i = 0; i < 175; i++) {
    let angle = i * 2.3999 + q * 0.25 + ((t - 1800) / 1200) * 0.08;
    const scatter = Math.sin(i * 155) * 0.04 + Math.sin(i * 57) * 0.073,
      x = Math.cos(angle) * r * (1 + scatter),
      y = Math.sin(angle) * ry * (1 + scatter);
    g.beginPath();
    g.arc(x, y, 0.18 + (i % 7) * 0.075, 0, tau);
    g.globalAlpha =
      presence * (0.42 + 0.52 * Math.abs(Math.sin(i * 9 + q * 3)));
    g.fillStyle = i % 4 ? "#ffe6a1" : "#ffffff";
    g.fill();
  }
  for (let j = 0; j < 10; j++) {
    const a = (j * tau) / 10 - 0.16 + 0.28 * q,
      x = r * Math.cos(a),
      y = ry * Math.sin(a);
    star(g, x, y, j % 3 ? 3.4 : 6.4, presence, skyGold);
  }
  for (let j = 0; j < 2; j++) {
    const a = j * Math.PI + q * 4.6;
    star(g, r * Math.cos(a), ry * Math.sin(a), 10, pulse(q), skyGold);
  }
  g.restore();
  g.save();
  g.globalCompositeOperation = "destination-out";
  g.drawImage(item.shadowMask, 0, 0, 210, 315);
  g.restore();
}
function galaxy(g: Brush, t: number, x: number, y: number) {
  const p = ease(t, 530, 1690),
    shine = 0.58 + 0.42 * pulse(p);
  g.save();
  g.translate(x, y);
  g.rotate(-0.44);
  g.scale(1, 0.65);
  aura(g, 0, 0, 32, 0.7 < p ? "#ffae4d" : skyGold, 0.28 * shine);
  for (let j = 0; j < 2; j++) {
    g.beginPath();
    for (let k = 0; k < 70; k++) {
      const r = k * (0.18 + 0.19 * p),
        a = k * 0.108 + Math.PI * j + t * 0.0016;
      const u = Math.cos(a) * r,
        v = Math.sin(a) * r;
      if (k) g.lineTo(u, v);
      else g.moveTo(u, v);
    }
    g.globalAlpha = shine;
    g.lineWidth = 0.89;
    g.strokeStyle = j ? "#ffdf93" : "#fff6dd";
    g.stroke();
    for (let k = 6; k < 70; k += 7) {
      const r = k * (0.18 + 0.19 * p),
        a = k * 0.108 + Math.PI * j + t * 0.0016;
      star(
        g,
        Math.cos(a) * r,
        Math.sin(a) * r,
        1.25 + 1.2 * pulse(p),
        shine * 0.8,
        skyGold,
      );
    }
  }
  g.restore();
  star(g, x, y, 4.3 + 5.2 * pulse(p), 0.75, skyGold);
}
function finale(item: Scene, g: Brush, t: number, key: string) {
  const tree = key === "worldtree",
    whale = key === "whale",
    cx = whale ? 95 : 105,
    cy = whale ? 151 : tree ? 241 - 128 * ease(t, 610, 1650) : 134;
  const opened = tree ? ease(t, 555, 1760) : ease(t, 905, 1800);
  if (t < 1800) {
    const r = 2 + 258 * opened;
    const m = g.createRadialGradient(
      cx,
      cy,
      Math.max(0, r - 39),
      cx,
      cy,
      r + 36,
    );
    m.addColorStop(0, "#080b2300");
    m.addColorStop(0.58, "#0a0c2586");
    m.addColorStop(1, "#090a21f5");
    g.fillStyle = m;
    g.fillRect(0, 0, 210, 315);
    const q = ease(t, 360, 1100);
    for (let i = 0; i < 34; i++) {
      const a = tau * i * 0.618 + q * 1.06,
        R = (26 + ((i * 91) % 97)) * (1 - q),
        power = ease(t, 180, 410) * (1 - ease(t, 970, 1160));
      star(
        g,
        cx + Math.cos(a) * R,
        cy + Math.sin(a) * R * 0.84,
        1 + (i % 4.5),
        power,
        i % 3 ? skyGold : "#fffaff",
      );
    }
    const k = pct(t, 660, 1700);
    aura(g, cx, cy, 18 + 76 * pulse(k), skyGold, 0.55 * pulse(k));
    star(g, cx, cy, 6 + 17 * pulse(k), 1 - k, skyGold);
    if (k > 0.25 && k < 1)
      ellipse(
        g,
        cx,
        cy,
        5 + 125 * opened,
        3 + 77 * opened,
        -0.22,
        pulse(pct(k, 0.25, 1)) * 0.8,
        skyGold,
        0.9,
      );
  } else goldenOrbit(item, g, t);
  if (whale) galaxy(g, t, cx, cy);
  if (t > 1190 && t < 2670) {
    const z = pct(t, 1190, 2670);
    for (let i = 0; i < 36; i++) {
      const a = i * 2.4,
        r = (55 + ((i * 7) % 101)) * out(z);
      star(
        g,
        cx + Math.cos(a) * r,
        cy + Math.sin(a) * r * 0.87,
        1.3 + (i % 4),
        pulse(z) * 0.88,
        i % 5 ? skyGold : "#ffe8cd",
      );
    }
  }
}
function scatter(g: Brush, t: number) {
  const { width: w, height: h } = g.canvas;
  g.clearRect(0, 0, w, h);
  if (t < 1940 || t >= 2760) return;
  const p = pct(t, 1940, 2760),
    x = w * 0.5,
    y = h * 0.42;
  for (let i = 0; i < 57; i++) {
    const z = pct(p, (i % 8) / 31, 1),
      r = (0.45 + (i % 6) * 0.016) * (0.59 + 0.41 * out(z)),
      a = i * 2.4;
    star(
      g,
      x + w * r * Math.cos(a),
      y + h * r * 0.84 * Math.sin(a),
      2.7 + (i % 10),
      pulse(z) ** 0.85,
      skyGold,
    );
  }
}
// Paths use the 1024 × 1536 coordinate system of each source painting.
// Sample the curves once. Their front and tail are a pure function of the playhead.
function along(parts: number[][]) {
  let [x, y] = parts[0],
    len = 0,
    pts = [[x, y, 0]];
  for (let s = 1; s < parts.length; s++) {
    const [a, b, c, d, u, v] = parts[s],
      x0 = x,
      y0 = y;
    for (let i = 1; i <= 26; i++) {
      const t = i / 26,
        r = 1 - t;
      const X =
        r ** 3 * x0 + 3 * r * r * t * a + 3 * r * t * t * c + t ** 3 * u;
      const Y =
        r ** 3 * y0 + 3 * r * r * t * b + 3 * r * t * t * d + t ** 3 * v;
      len += Math.hypot(X - x, Y - y);
      x = X;
      y = Y;
      pts.push([x, y, len]);
    }
  }
  return pts.map(([x, y, d]) => [x, y, d / len]);
}
const arboreal: Trace[] = [
  [
    630,
    1570,
    along([
      [523, 1188],
      [449, 1139, 478, 1042, 456, 988],
      [430, 850, 553, 809, 581, 703],
      [614, 590, 523, 587, 545, 486],
    ]),
  ],
  [
    1040,
    1640,
    along([
      [514, 798],
      [460, 679, 320, 768, 262, 634],
      [208, 593, 143, 569, 88, 540],
    ]),
  ],
  [
    1140,
    1690,
    along([
      [561, 762],
      [659, 656, 742, 713, 873, 585],
      [915, 533, 909, 509, 932, 485],
    ]),
  ],
  [
    1360,
    1830,
    along([
      [579, 620],
      [464, 559, 433, 487, 337, 469],
      [245, 454, 248, 375, 159, 388],
    ]),
  ],
  [
    1380,
    1850,
    along([
      [579, 615],
      [597, 540, 672, 550, 714, 466],
      [744, 399, 828, 344, 905, 319],
    ]),
  ],
  [
    1510,
    1920,
    along([
      [545, 487],
      [580, 397, 435, 389, 598, 249],
      [622, 225, 605, 201, 616, 189],
    ]),
  ],
];
const petals = [
  [184, 669],
  [842, 650],
  [378, 617],
  [784, 578],
  [157, 565],
  [903, 523],
  [252, 468],
  [369, 404],
  [716, 367],
  [850, 343],
  [161, 388],
  [932, 400],
  [413, 286],
  [536, 277],
  [659, 230],
  [618, 188],
];
const antlerLines: Trace[] = [
  [
    1240,
    1850,
    along([
      [651, 548],
      [525, 461, 438, 609, 306, 457],
      [245, 366, 210, 310, 243, 246],
    ]),
  ],
  [
    1290,
    1910,
    along([
      [648, 550],
      [559, 465, 435, 590, 295, 474],
      [216, 445, 41, 396, 148, 280],
    ]),
  ],
  [
    1400,
    1880,
    along([
      [641, 545],
      [524, 458, 442, 547, 389, 445],
      [365, 422, 365, 397, 395, 370],
    ]),
  ],
  [
    1240,
    1780,
    along([
      [665, 535],
      [748, 487, 888, 534, 811, 337],
      [797, 285, 758, 236, 693, 226],
    ]),
  ],
  [
    1280,
    1850,
    along([
      [668, 536],
      [746, 473, 789, 586, 843, 404],
      [878, 355, 964, 310, 904, 238],
    ]),
  ],
  [
    1390,
    1950,
    along([
      [670, 539],
      [753, 490, 788, 570, 897, 475],
      [941, 448, 977, 434, 919, 369],
    ]),
  ],
];
function filament(g: Brush, stroke: Trace, t: number, ink: string) {
  const [start, stop, points] = stroke;
  if (t <= start || t >= stop + 440) return;
  const p = pct(t, start, stop),
    head = p * 0.86 + 0.14 * ease(p, 0, 1);
  const tail = clamp(head - 0.56 + 0.56 * ease(t, stop, stop + 350)),
    opacity =
      ease(t, start, start + 110) * (1 - ease(t, stop + 50, stop + 430));
  let x, y;
  g.save();
  g.lineJoin = "round";
  g.lineCap = "round";
  g.beginPath();
  for (const [X, Y, z] of points) {
    if (z > head) break;
    if (z <= tail) g.moveTo(X, Y);
    else g.lineTo(X, Y);
    x = X;
    y = Y;
  }
  for (const [width, tone, a] of [
    [44, ink, 0.15],
    [19, ink, 0.46],
    [7, "#ffe38f", 0.84],
    [3, "#fffbe4", 1],
  ] as const) {
    g.strokeStyle = tone;
    g.globalAlpha = a * opacity;
    g.lineWidth = width;
    g.stroke();
  }
  g.restore();
  if (x !== undefined && y !== undefined) {
    aura(g, x, y, 83, ink, 0.6 * opacity);
    star(g, x, y, 26, opacity, ink);
  }
}
function bloom(
  g: Brush,
  x: number,
  y: number,
  r: number,
  shine: number,
  rotation: number,
) {
  if (shine < 0.005) return;
  g.save();
  g.translate(x, y);
  g.rotate(rotation);
  g.globalAlpha = shine;
  for (let i = 0; i < 5; i++) {
    g.rotate(Math.PI * 0.4);
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(-r * 0.26, -r * 0.26, -r * 0.33, -r * 0.7, 0, -r);
    g.bezierCurveTo(r * 0.33, -r * 0.7, r * 0.26, -r * 0.26, 0, 0);
    g.closePath();
    g.fillStyle = "#ffc452";
    g.fill();
    g.strokeStyle = "#fff5be";
    g.lineWidth = 1.8;
    g.stroke();
  }
  g.restore();
  star(g, x, y, r * 0.52, shine, "#ffca50");
}
// Leave six flowers visible when the rest of the canopy fades.
const lastingFlowers = new Set([0, 3, 5, 6, 9, 12]);
function treeGlow(g: Brush, t: number) {
  const root = pct(t, 345, 1150);
  if (root > 0 && root < 1) {
    const k = pulse(root);
    ellipse(
      g,
      522,
      1182,
      20 + 335 * out(root),
      4 + 42 * out(root),
      0,
      0.83 * k,
      "#ffeaa0",
      3,
    );
    star(g, 520, 1182, 65, k, "#ffcc62");
  }
  for (const stroke of arboreal) filament(g, stroke, t, "#ffcb57");
  const wave = ease(t, 1320, 2250);
  if (wave > 0) {
    for (let j = 0; j < petals.length; j++) {
      const [x, y] = petals[j],
        f = pct(t, 1390 + j * 43, 1790 + j * 43);
      if (!f) continue;
      const keep = lastingFlowers.has(j);
      const a =
          ease(f, 0, 0.59) *
          (1 - (keep ? 0.12 : 1) * ease(t, 2290 + j * 11, 2970)),
        burst = pulse(f);
      const r =
        (j % 3 === 0 ? 34 : 24) *
        (0.46 + 0.54 * out(f) + 0.34 * burst) *
        (1 - (keep ? 0.06 : 0.42) * ease(t, 2360, 2920));
      aura(g, x, y, 68 + 37 * burst, "#ffbf3b", a * 0.74);
      bloom(g, x, y, r, a, j * 0.73 + 0.59 * f);
      if (t < 2730) {
        const m = pct(t, 1510 + j * 39, 2150 + j * 37);
        star(
          g,
          x + Math.sin(j * 25) * m * 42,
          y - 66 * m,
          9 + 6 * (j % 2),
          pulse(m),
          "#fff48c",
        );
      }
    }
    const core = pct(t, 1460, 2470);
    star(g, 545, 485, 21 + 63 * pulse(core), 0.84 * wave, "#ffcd66");
  }
}
// Soften the highlights at the antler tips without dimming the underlying painting.
const antlerIntensity = 0.85;
function stagGlow(g: Brush, t: number) {
  for (const stroke of antlerLines) filament(g, stroke, t, "#ffd471");
  if (t < 1740) return;
  for (let j = 0; j < antlerLines.length; j++) {
    const [, end, pts] = antlerLines[j],
      [x, y] = pts[pts.length - 1];
    const z = pct(t, end - 60, end + 720),
      shine = pulse(z),
      appear = ease(z, 0, 0.16);
    if (!appear) continue;
    const sign = j < 3 ? -1 : 1;
    aura(g, x, y, 96 + 48 * shine, "#ffbf57", 0.64 * shine * antlerIntensity);
    star(
      g,
      x,
      y,
      24 + 41 * shine,
      antlerIntensity * appear * (1 - 0.48 * ease(t, 2430, 2910)),
      "#ffd471",
    );
    for (let i = 0; i < 7; i++) {
      const a = -1.48 + i * 0.47 + 0.14 * Math.sin(j * 31 + i * 2),
        m = out(z),
        d = 27 + ((i * 57 + j * 32) % 123);
      const u = sign * d * (0.5 + Math.cos(a)),
        v = d * Math.sin(a) + 16;
      const xx = x + u * m,
        yy = y + v * m - 34 * z * z;
      g.save();
      g.strokeStyle = i % 3 ? "#ffdd8f" : "#edceff";
      g.globalAlpha = shine * 0.65;
      g.lineWidth = i % 2 ? 2.3 : 1.6;
      g.beginPath();
      g.moveTo(xx, yy);
      g.lineTo(
        x + u * (m - 0.24 * shine),
        y + v * (m - 0.24 * shine) - 26 * z * z,
      );
      g.stroke();
      g.restore();
      star(
        g,
        xx,
        yy,
        6 + ((j * 7 + i * 17) % 15),
        shine,
        i % 3 ? "#ffdd8a" : "#ece5ff",
      );
    }
  }
  const k = pct(t, 1650, 2750);
  star(
    g,
    563,
    360,
    20 + 58 * pulse(k),
    antlerIntensity * 0.99 * pulse(k),
    "#ffdf88",
  );
}

export const stageDuration = [0, 0, 1050, 1350, 1450, 1650, 3000] as const;

export function stagePainter(
  image: HTMLImageElement,
  canvas: HTMLCanvasElement,
  sparks: HTMLCanvasElement | null,
  stage: ConstellationStageNumber,
  key: string,
) {
  const scene: Scene = { image };
  const g = canvas.getContext("2d");
  const particles = sparks?.getContext("2d");
  const ink = colors[key] ?? lavender;
  return (t: number) => {
    if (!g) return;
    const p = clamp(t / stageDuration[stage]);
    g.setTransform(3, 0, 0, 3, 0, 0);
    g.clearRect(0, 0, 210, 315);
    if (stage === 6) {
      finale(scene, g, t, key);
      if (particles) scatter(particles, t);
      g.setTransform(canvas.width / 1024, 0, 0, canvas.height / 1536, 0, 0);
      if (key === "worldtree") treeGlow(g, t);
      if (key === "deer") stagGlow(g, t);
      return;
    }
    if (p === 1) return;
    const ice = "#bfdaff";
    if (stage === 2) {
      for (let i = 0; i < 9; i++) {
        const z = pct(p, i * 0.038, 0.67 + i * 0.038),
          a = i * 2.4 + 0.35 * z,
          r = 12 + i * 7 + 54 * (1 - z);
        star(
          g,
          105 + r * Math.cos(a),
          151 + r * 0.75 * Math.sin(a),
          3 + 3 * z,
          pulse(z),
          i % 2 ? ice : honey,
        );
      }
      star(g, 105, 151, 10, pulse(pct(p, 0.4, 1)), honey);
    } else if (stage === 3) {
      lineTrail(g, route3[key] ?? route3.deer, p, ink);
      aura(g, 105, 150, 81, ink, 0.23 * pulse(p));
      for (let i = 0; i < 11; i++) {
        const a = i * 2.4,
          r = 50 + ((i * 33) % 54);
        star(
          g,
          105 + Math.cos(a) * r,
          151 + Math.sin(a) * r * 0.81,
          1.5 + (i % 5),
          pulse(pct(p, 0.2 + i * 0.03, 0.58 + i * 0.04)),
          ink,
        );
      }
    } else if (stage === 4) {
      const z = pct(p, 0, 0.95),
        y = 229 - 157 * z,
        r = 38 + 46 * pulse(z);
      ellipse(g, 105, y, r, r * 0.24, -0.14, pulse(z) * 0.76, lavender, 0.8);
      for (let i = 0; i < 11; i++) {
        const a = tau * (z + i / 11);
        star(
          g,
          105 + r * Math.cos(a),
          y + r * (0.24 * Math.sin(a) - 0.14 * Math.cos(a)),
          2 + (i % 4),
          pulse(z),
          i % 2 ? lavender : ice,
        );
      }
      aura(g, 105, 147, 68, lavender, pulse(z) * 0.27);
    } else if (stage === 5) silver(g, p, ink);
  };
}
