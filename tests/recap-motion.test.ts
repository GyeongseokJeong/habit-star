import { it, expect } from "vitest";
import { revealDuration } from "@/lib/constellation/recap-motion";
it("skips fast or reduced-motion recaps and shortens interrupted joins", () => {
  expect(
    [299, 300, 699, 700, 1599, 1600, 4200].map((t) => revealDuration(t, false)),
  ).toEqual([0, 108, 108, 172, 172, 260, 260]);
  expect(revealDuration(4200, true)).toBe(0);
});
