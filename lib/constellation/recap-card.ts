// Deliberately small export boundary. No habit/account objects or DOM screenshots.
export type RecapCard = {
  period: string;
  days: number;
  total: number;
  points: number;
  art: string;
  collection: string;
  stage: number;
  monthlyDays?: number[];
};

const seasons = [
  { name: "겨울", asset: "winter", color: "#9daeff" },
  { name: "봄", asset: "spring", color: "#ff7ea9" },
  { name: "여름", asset: "summer", color: "#42e7ff" },
  { name: "가을", asset: "autumn", color: "#ff9428" },
];
export function seasonFor(period: string) {
  return period.length === 7
    ? seasons[Math.floor((Number(period.slice(-2)) % 12) / 3)]
    : null;
}
async function load(src: string, signal?: AbortSignal) {
  const img = new Image();
  img.src = src;
  const cancel = () => img.removeAttribute("src");
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    await img.decode();
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
  return img;
}
type Context = CanvasRenderingContext2D;
const gold = "#ffda8e",
  white = "#faf8ff",
  soft = "#d6d3ea",
  night = "#0c1029";
function decorate(
  ctx: Context,
  img: HTMLImageElement,
  season: (typeof seasons)[number],
  quiet: boolean,
) {
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  const tint = ctx.createRadialGradient(540, 565, 245, 540, 565, 595);
  tint.addColorStop(0, season.color + "00");
  tint.addColorStop(1, season.color + "39");
  ctx.fillStyle = tint;
  ctx.fillRect(0, 158, 1080, 864);
  ctx.globalAlpha = quiet ? 0.58 : 0.87;
  if (season.asset === "spring" || season.asset === "autumn") {
    // Pull the dense clusters to the outer edges. Let just a few smaller
    // petals/leaves drift inward, away from the central constellation.
    const spring = season.asset === "spring";
    ctx.drawImage(img, 0, 0, 384, 512, -10, spring ? 302 : 346, 407, 544);
    ctx.drawImage(img, 384, 0, 384, 512, 716, spring ? 372 : 290, 376, 501);
    ctx.globalAlpha *= 0.76;
    const [x, y, w, h] = spring ? [638, 149, 47, 47] : [638, 365, 56, 57];
    for (const [dx, dy, size, angle] of [
      [193, 423, 29, 0.6],
      [248, 345, 17, -0.4],
      [884, 696, 24, -0.7],
      [836, 773, 16, 0.25],
    ]) {
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(angle);
      ctx.drawImage(
        img,
        x,
        y,
        w,
        h,
        -size / 2,
        -size / 2,
        size,
        (size * h) / w,
      );
      ctx.restore();
    }
  } else ctx.drawImage(img, -10, 258, 1100, 730);
  ctx.restore();
}

function label(
  ctx: Context,
  value: string,
  x: number,
  y: number,
  size: number,
  color = white,
  max = 980,
  serif = false,
) {
  ctx.fillStyle = color;
  ctx.font =
    "600 " +
    size +
    "px " +
    (serif ? '"Noto Serif KR",serif' : "system-ui,sans-serif");
  ctx.fillText(value, x, y, max);
}
function constellation(ctx: Context, values: number[]) {
  const peak = Math.max(...values);
  const stars = values.map((v, i) => ({
    x: 102 + i * 79.6,
    y: 938 - v * 4,
    bright: v > 0 && v === peak,
    v,
  }));
  ctx.save();
  ctx.beginPath();
  for (const { x, y } of stars) ctx.lineTo(x, y);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#ffe39d9c";
  ctx.stroke();
  stars.forEach(({ x, y, v, bright }, i) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = v ? white : "#696b89";
    ctx.shadowColor = gold;
    ctx.shadowBlur = bright ? 26 : v ? 12 : 0;
    const size = bright ? 27 : v ? 13 : 5;
    ctx.beginPath();
    ctx.moveTo(0, -size);
    for (let j = 0; j < 4; j++) {
      ctx.quadraticCurveTo(size * 0.13, -size * 0.13, size, 0);
      ctx.rotate(Math.PI / 2);
    }
    ctx.fill();
    if (v) ctx.fill();
    ctx.restore();
    label(ctx, String(i + 1), x, 987, 31, bright ? gold : soft);
  });
  ctx.restore();
}
export async function paintRecap(
  canvas: HTMLCanvasElement,
  data: RecapCard,
  signal?: AbortSignal,
) {
  const season = seasonFor(data.period);
  const [art, layer] = await Promise.all([
    load(data.art, signal),
    season ? load("/assets/recap/" + season.asset + ".webp", signal) : null,
    document.fonts.ready,
  ]);
  signal?.throwIfAborted();
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Canvas unavailable");
  ctx.textAlign = "center";
  ctx.fillStyle = night;
  ctx.fillRect(0, 0, 1080, 1350);
  for (let i = 1; i <= 105; i++) {
    ctx.fillStyle = i % 5 ? "#c8d1ff45" : "#eef1ff99";
    ctx.fillRect(
      (i * 431.2) % 1080,
      (i * 213.7) % 1350,
      (i % 3) + 1,
      (i % 3) + 1,
    );
  }
  const whale = data.collection === "whale" && data.stage >= 5;
  const width = whale
    ? 1458
    : data.collection === "worldtree"
      ? 1660
      : data.stage === 2
        ? 1620
        : 1740;
  const height = (width * art.naturalHeight) / art.naturalWidth;
  const top = (season ? 575 : 492) - height / 2;
  ctx.drawImage(art, 1080 - width, top, width, height);

  const shade = ctx.createLinearGradient(0, top, 0, top + height);
  for (const [stop, alpha] of [
    [0, "ff"],
    [0.12, "00"],
    [0.85, "00"],
    [1, "ff"],
  ] as const)
    shade.addColorStop(stop, night + alpha);
  ctx.fillStyle = shade;
  ctx.fillRect(0, top - 2, 1080, height + 4);
  if (layer && season) {
    decorate(ctx, layer, season, whale || data.stage <= 2);
    const fade = ctx.createLinearGradient(0, 158, 0, 1022);
    fade.addColorStop(0, night);
    fade.addColorStop(0.19, night + "00");
    fade.addColorStop(0.79, night + "00");
    fade.addColorStop(1, night);
    ctx.fillStyle = fade;
    ctx.fillRect(0, 158, 1080, 864);
  }
  const year = data.period.slice(0, 4) + "년";
  label(
    ctx,
    "✦   " + year + " " + (season?.name ?? "연간 결산") + "   ✦",
    540,
    112,
    38,
    gold,
  );
  label(
    ctx,
    season
      ? Number(data.period.slice(-2)) + "월, 나의 별자리"
      : "열두 달의 별자리",
    540,
    220,
    80,
    white,
    990,
    true,
  );
  if (data.monthlyDays) constellation(ctx, data.monthlyDays);
  const y = season ? 1065 : 1134;
  [data.days, data.total, data.points].forEach((v, i) => {
    const x = 180 + 360 * i;
    label(
      ctx,
      v.toLocaleString("ko-KR") + ["일", "회", "점"][i],
      x,
      y,
      i ? 65 : 78,
      i ? white : gold,
      313,
    );
    label(ctx, ["실천한 날", "총 실천", "모은 별빛"][i], x, y + 70, 39, soft);
    if (i) {
      ctx.fillStyle = "#b6b2dc50";
      ctx.fillRect(x - 180, y - 42, 2, 108);
    }
  });
  label(ctx, "✧ 별하루", 540, 1283, 41, gold);
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error())), "image/png"),
  );
}
