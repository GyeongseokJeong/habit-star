// Independent 24-week null, random weekday schedules and shared logging gaps.
// Repeated scans use overlapping windows from the same account.
import assert from "node:assert/strict";
import { links } from "../lib/insights/engine.ts";
let seed = 824113;
const rand = () => {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
const array = (n, f) => Array.from({ length: n }, (_, i) => f(i));
let first = 0,
  ever = 0;
const accounts = 1000;
for (let t = 0; t < accounts; t++) {
  const missing = array(245, () => rand() < 0.1);
  const all = array(8, (id) => {
    const rate = array(7, (d) => (d < 5 ? 0.65 : 0.35));
    const scheduled = array(7, () => id < 2 || rand() < 0.7);
    return {
      id: String(id),
      values: array(245, (i) =>
        !scheduled[i % 7] || missing[i] ? null : +(rand() < rate[i % 7]),
      ),
    };
  });
  for (let w = 0; w < 12; w++) {
    const matches = links(
      all.map((h) => ({
        id: h.id,
        values: h.values.slice(7 * w, 7 * w + 168),
      })),
    );
    if (matches.length) {
      first += +(w === 0);
      ever++;
      break;
    }
  }
}
console.log({ accounts, first, ever });
assert(first / accounts <= 0.05 && ever / accounts <= 0.12);
