import { expect, it } from "vitest";
import { seasonFor } from "@/lib/constellation/recap-card";
it("chooses the season of the archived month and keeps year cards neutral", () => {
  expect(
    Array.from(
      { length: 12 },
      (_, i) => seasonFor("2026-" + String(i + 1).padStart(2, "0"))?.name,
    ),
  ).toEqual([
    "겨울",
    "겨울",
    "봄",
    "봄",
    "봄",
    "여름",
    "여름",
    "여름",
    "가을",
    "가을",
    "가을",
    "겨울",
  ]);
  expect(seasonFor("2026")).toBeNull();
});
