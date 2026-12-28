// Aligned Monday-first series of closed weeks only. null never means failure.
export type Point = 0 | 1 | null;
export interface Series {
  id: string;
  values: Point[];
  changed?: boolean;
  inferred?: boolean[];
}
type Pair = { i: number; d: number; x: number; y: number };
export type Decision =
  | "insufficient"
  | "constant"
  | "weekday"
  | "uncertain"
  | "linked"
  | "coverage"
  | "serial";
export const percent = (x: number) => Math.round(x * 1000) / 10;
export const gapText = (gap: number) =>
  Math.abs(percent(gap)) +
  "%p " +
  (gap > 0 ? "높았어요" : gap < 0 ? "낮았어요" : "차이예요");
function contrast(rows: Pair[]) {
  const n = [0, 0],
    y = [0, 0];
  for (const row of rows) {
    n[row.x]++;
    y[row.x] += row.y;
  }
  const min = Math.min(...n);
  return { n, y, min, diff: min ? y[1] / n[1] - y[0] / n[0] : null };
}
// Exact two-tailed conditional test. Each 4-week block x weekday retains
// its observed margins under the null of exchangeability inside that stratum.
const choose = (n: number, k: number) => {
  let r = 1;
  for (let j = 1; j <= k; j++) r = (r * (n - j + 1)) / j;
  return r;
};
export function exactTail(pairs: Pair[], span = 28) {
  const cells = new Map<number, number[]>();
  for (const { i, d, x, y } of pairs) {
    const key = Math.floor(i / span) * 7 + d;
    if (!cells.has(key)) cells.set(key, [0, 0, 0, 0]);
    const c = cells.get(key)!;
    c[0]++;
    c[1] += x;
    c[2] += y;
    c[3] += x * y;
  }
  let dist = [1],
    obs = 0,
    mean = 0;
  for (const [n, x, y, xy] of cells.values()) {
    if (!x || !y || x === n || y === n) continue;
    obs += xy;
    mean += (x * y) / n;
    const next: number[] = Array(dist.length + Math.min(x, y)).fill(0);
    for (let k = Math.max(0, x + y - n); k <= Math.min(x, y); k++) {
      const w = (choose(y, k) * choose(n - y, x - k)) / choose(n, x);
      for (let j = 0; j < dist.length; j++) next[j + k] += w * dist[j];
    }
    dist = next;
  }
  const p = dist.reduce(
    (v, x, i) =>
      v + (Math.abs(i - mean) + 1e-10 >= Math.abs(obs - mean) ? x : 0),
    0,
  );
  return { p: Math.min(p, 1), sign: Math.sign(obs - mean) };
}
function serialRisk(pairs: Pair[], key: "x" | "y") {
  let n = 0,
    a = 0,
    b = 0,
    c = 0;
  for (let j = 1; j < pairs.length; j++) {
    const prev = pairs[j - 1],
      now = pairs[j];
    if (now.i !== prev.i + 1) continue;
    n++;
    a += prev[key];
    b += now[key];
    c += prev[key] * now[key];
  }
  return (
    n < 20 ||
    Math.abs((n * c - a * b) / Math.sqrt(a * b * (n - a) * (n - b)) || 0) > 0.38
  );
}

export const MIN_COMPARISON_DAYS = 10;

export function compare(
  a: Series,
  b: Series,
  lag: 0 | 1,
  habitCount: number,
  activity?: number[],
) {
  const length = a.values.length,
    pairs: Pair[] = [];
  let unsupported = 0;
  for (let i = 0; i < length - lag; i++) {
    const x = a.values[i],
      y = b.values[i + lag];
    if (x == null || y == null) continue;
    // Avoid treating activity on the *other* side of a comparison as
    // independent evidence of a negative response (selection bias).
    if (activity) {
      if (
        (a.inferred?.[i] && activity[i] - (b.values[i] ?? 0) < 1) ||
        (b.inferred?.[i + lag] &&
          activity[i + lag] - (a.values[i + lag] ?? 0) < 1)
      )
        unsupported++;
    }
    pairs.push({ i, d: i % 7, x, y });
  }
  const base = contrast(pairs);
  const halves = [
    contrast(pairs.filter((r) => r.i < length / 2)),
    contrast(pairs.filter((r) => r.i >= length / 2)),
  ];
  const groups = Array.from({ length: 7 }, (_, d) =>
    contrast(pairs.filter((r) => r.d === d)),
  );
  const balanced = groups.filter((g) => g.min > 0);
  const common = balanced.reduce((sum, g) => sum + g.n[0] + g.n[1], 0);
  const adjusted = common
    ? balanced.reduce((s, g) => s + g.diff! * (g.n[0] + g.n[1]), 0) / common
    : null;
  const family = Math.max(1, 2 * habitCount * (habitCount - 1));
  let corrected: number | null = null;
  function decide(): Decision {
    if (base.min < MIN_COMPARISON_DAYS || base.diff === null) return "insufficient";
    if (pairs.every((r) => r.y === pairs[0].y)) return "constant";
    const dir = Math.sign(base.diff),
      size = Math.abs(base.diff);
    if (size < 0.05) return "uncertain";
    if (adjusted !== null && adjusted * dir < size / 2) return "weekday";
    if (
      unsupported ||
      a.changed ||
      b.changed ||
      pairs.length < 56 ||
      base.min < 16
    )
      return "coverage";
    if (
      size < 0.15 ||
      adjusted === null ||
      adjusted * dir < 0.12 ||
      common < pairs.length * 0.6 ||
      balanced.filter((g) => g.min >= 2).length < 3
    )
      return "uncertain";
    if (halves.some((h) => h.min < 6 || h.diff === null || h.diff * dir < 0.1))
      return "uncertain";
    for (let week = 0; week < length; week += 7) {
      const rest = contrast(pairs.filter((r) => r.i < week || r.i >= week + 7));
      if (rest.diff === null || rest.diff * dir < 0.1) return "uncertain";
    }
    if (serialRisk(pairs, "x") || serialRisk(pairs, "y")) return "serial";
    const first = exactTail(pairs),
      second = exactTail(pairs, 42);
    corrected = Math.min(1, Math.max(first.p, second.p) * family);
    return first.sign === dir && second.sign === dir && corrected <= 0.05
      ? "linked"
      : "uncertain";
  }
  const decision = decide();
  return {
    ...base,
    decision,
    corrected: corrected as number | null,
    adjusted,
    common,
    groups,
    halves,
    pairs,
    unsupported,
    lag,
    a: a.id,
    b: b.id,
  };
}
export type Comparison = ReturnType<typeof compare>;
export type Link = Pick<
  Comparison,
  "a" | "b" | "lag" | "min" | "corrected" | "diff"
>;
function prefer(a: Link, b: Link) {
  return (
    (a.corrected ?? 1) - (b.corrected ?? 1) ||
    b.min - a.min ||
    Math.abs(b.diff ?? 0) - Math.abs(a.diff ?? 0)
  );
}
export function activityCounts(rows: Series[]) {
  return Array.from({ length: rows[0]?.values.length ?? 0 }, (_, i) =>
    rows.reduce((n, r) => n + (r.values[i] ?? 0), 0),
  );
}
export function links(series: Series[]): Link[] {
  const activity = activityCounts(series);
  const out: Link[] = [];
  // Ineligible series cannot meet even the smaller arm requirement in either direction.
  const eligible = series.filter((s) => {
    const n = s.values.filter((x) => x != null).length,
      y = s.values.filter(Boolean).length;
    return !s.changed && n >= 56 && y >= 1 && y < n;
  });
  for (let i = 0; i < eligible.length; i++)
    for (let j = i + 1; j < eligible.length; j++) {
      const a = eligible[i],
        b = eligible[j];
      const same: Link[] = [];
      for (const [x, y] of [
        [a, b],
        [b, a],
      ])
        for (const lag of [0, 1] as const) {
          const p = compare(x, y, lag, series.length, activity);
          if (p.decision !== "linked") continue;
          const item = {
            a: x.id,
            b: y.id,
            lag,
            min: p.min,
            corrected: p.corrected,
            diff: p.diff,
          };
          (lag ? out : same).push(item);
        }
      // ID values never choose a direction. Keep both directed next-day results.
      if (same.length) out.push(same.sort(prefer)[0]);
    }
  return out.sort(prefer);
}
