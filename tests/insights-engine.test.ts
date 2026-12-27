import { expect, it } from "vitest";
import {
  compare,
  exactTail,
  links,
  type Point,
  type Series,
} from "@/lib/insights/engine";
const sample = (id: string, indices: number[]): Series => ({
  id,
  values: Array.from({ length: 84 }, (_, i) => (indices.includes(i) ? 1 : 0)),
});
const make = () => {
  let seed = 23;
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
};
it("agrees with exhaustive 4 choose 2 permutations and their independent product", () => {
  const rows = [0, 1, 2, 3].map((j) => ({
    i: j * 7,
    d: 0,
    x: +(j < 2),
    y: +(j < 2),
  }));
  expect(exactTail(rows).p).toBeCloseTo(2 / 6, 12);
  expect(
    exactTail([...rows, ...rows.map((x) => ({ ...x, i: x.i + 1, d: 1 }))]).p,
  ).toBeCloseTo(2 / 36, 12);
});
it("both directions compete before deduplication even when only one passes", () => {
  const rand = make();
  for (let t = 0; t < 200; t++) {
    const a: Series = {
      id: "a",
      values: Array.from({ length: 84 }, () => (rand() < 0.8 ? 1 : 0)),
    };
    const b: Series = {
      id: "b",
      values: a.values.map((v) => (rand() < (v ? 0.8 : 0.2) ? 1 : 0)),
    };
    if (
      compare(a, b, 0, 2).decision === "linked" ||
      compare(b, a, 0, 2).decision !== "linked"
    )
      continue;
    for (const [x, y] of [
      [a, b],
      [{ ...a, id: "z" }, b],
      [b, a],
    ]) {
      expect(
        links([x, y])
          .filter((l) => !l.lag)
          .map((l) => l.a),
      ).toEqual(["b"]);
    }
    return;
  }
  throw Error("missing asymmetric case");
});
it("holds sparse, all-perfect and missing observations and preserves lag boundary", () => {
  const one = sample("a", [0, 10]),
    perfect = sample(
      "b",
      Array.from({ length: 84 }, (_, i) => i),
    );
  one.values[5] = null;
  expect(compare(one, perfect, 1, 2).pairs.length).toBe(82);
  expect(links([one, perfect])).toEqual([]);
});
it("never uses the other habit alone to establish an inferred miss", () => {
  const random = make(),
    a: Series = {
      id: "a",
      values: Array.from({ length: 84 }, () => (random() < 0.5 ? 1 : 0)),
    };
  const b = { ...a, id: "b", values: a.values.map((v) => (1 - v!) as Point) };
  expect(links([a, b])[0].diff).toBe(-1);
  expect(
    links([a, b].map((x) => ({ ...x, inferred: x.values.map((v) => !v) }))),
  ).toEqual([]);
});
