import { expect, it } from "vitest";
import { CONSTELLATION_COLLECTIONS } from "@/lib/constellation/collections";
import { practiceLights, pulseTiming } from "@/lib/constellation/practice-lights";

for (const collection of CONSTELLATION_COLLECTIONS) {
  it(`anchors the practice feedback to all six ${collection.id} home images`, () => {
    for (const { stage, homeWidth, homeHeight } of collection.stages) {
      const lights = practiceLights(collection.id, stage);
      expect(lights.length).toBeGreaterThan(0);
      expect(lights.length).toBeLessThanOrEqual(6);
      if (stage === 1) expect(lights).toHaveLength(3);
      lights.forEach(([x, y, radius], index) => {
        expect(x - radius).toBeGreaterThan(homeWidth * 0.44);
        expect(x + radius).toBeLessThan(homeWidth);
        expect(y - radius).toBeGreaterThan(0);
        expect(y + radius).toBeLessThan(homeHeight);
        const { delay, duration } = pulseTiming(index, lights.length);
        expect(delay + duration).toBeLessThanOrEqual(1300);
        if (index === lights.length - 1) expect(delay + duration).toBe(1300);
      });
    }
  });
}

it("keeps the six-point preview cadence and skips unknown artwork", () => {
  const lights = practiceLights("deer", 4);
  expect(lights.map((_, i) => pulseTiming(i, lights.length).delay)).toEqual([0, 130, 260, 390, 520, 650]);
  expect(practiceLights("future-collection", 4)).toEqual([]);
});
