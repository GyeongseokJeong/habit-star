// Node 24. Seeded holdout. Each trial is an account, not an individual pair.
import { links, compare } from "../lib/insights/engine.ts";
import assert from "node:assert/strict";
const trials = Number(process.argv[2] || 1000);
let seed = 123109;
function rnd() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const series = (n, f) => Array.from({ length: n }, (_, i) => f(i));
let first = 0,
  ever = 0,
  missing = 0,
  detected = 0,
  reversed = 0;
for (let t = 0; t < trials; t++) {
  const raw = series(8, (id) => ({
    id: String(id),
    values: series(161, () => +(rnd() < 0.5)),
  }));
  for (let w = 0; w < 12; w++)
    if (
      links(
        raw.map((h) => ({ ...h, values: h.values.slice(w * 7, w * 7 + 84) })),
      ).length
    ) {
      if (w === 0) first++;
      ever++;
      break;
    }
  const skipped = series(84, () => rnd() < 0.2);
  const shared = series(8, (id) => ({
    id: String(id),
    values: series(84, (i) => (skipped[i] ? null : +(rnd() < 0.8))),
  }));
  missing += +(links(shared).length > 0);
  const a = { id: "x", values: series(84, () => +(rnd() < 0.5)) };
  const b = {
    id: "y",
    values: a.values.map((x) => +(rnd() < (x ? 0.8 : 0.2))),
  };
  detected += +(compare(a, b, 0, 8).decision === "linked");
  reversed += +(
    compare(a, { ...b, values: b.values.map((y) => 1 - y) }, 0, 8).decision ===
    "linked"
  );
}
console.log({ trials, first, ever, missing, detected, reversed });
assert(
  first / trials <= 0.05 &&
    ever / trials <= 0.12 &&
    missing / trials <= 0.05 &&
    detected / trials > 0.75 &&
    reversed / trials > 0.75,
);
for (const n of [3, 12, 30, 60]) {
  const group = series(n, (id) => ({
    id: String(id),
    values: series(84, () => +(rnd() < 0.5)),
  }));
  const times = series(7, () => {
    const t = performance.now();
    links(group);
    return performance.now() - t;
  });
  console.log(n, "habits median ms", times.sort((a, b) => a - b)[3].toFixed(1));
}
