import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "@playwright/test";
import { StarlightLoading, StarlightSyncProgress } from "../../components/starlight-loading";

// Render the real shared components in isolation: no artificial delay or auth
// state is required to observe the CSS animation deterministically.
const styles = readFileSync("app/starlight-loading.css", "utf8");
const globals = readFileSync("app/globals.css", "utf8");
const themeStyles = globals.slice(globals.indexOf(".byeolharu {"), globals.indexOf(".habit-emoji,"));
const loader = { view: { kind: "loading", phase: "fetching", canRetry: false } as const,
  onRetry() {}, onLogin() {}, onRecords() {} };
const surfaces = [
  renderToStaticMarkup(createElement(StarlightLoading, loader)),
  renderToStaticMarkup(createElement(StarlightLoading, { ...loader, embedded: true })),
  renderToStaticMarkup(createElement(StarlightSyncProgress, { phase: "fetching" })),
  renderToStaticMarkup(createElement(StarlightSyncProgress, { phase: "saving", inRecords: true })),
];

for (const theme of ["light", "dark"] as const) {
  test(`shared shooting star flows only right and respects reduced motion (${theme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "no-preference" });
    await page.setContent(`<style>${themeStyles}${styles}
      * { box-sizing: border-box; }
      body { margin: 0; }
      .fixture { padding: 16px; }
    </style><main class="byeolharu ${theme} fixture">${surfaces.join("")}</main>`);
    await expect(page.getByRole("progressbar")).toHaveCount(4);
    await expect(page.locator(".starlight-track-comet")).toHaveCount(2);
    await expect(page.locator(".starlight-sync-progress .starlight-waiting-star")).toHaveCount(2);
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 852 });
      const results = await page.locator(".starlight-track-comet").evaluateAll(async (comets) => {
        return Promise.all(comets.map(async (comet) => {
          const animation = comet.getAnimations()[0];
          animation.pause();
          await animation.ready;
          // Measure at the same keyframe before sampling. Pausing at an
          // arbitrary fractional translation can turn 13px into 12.999996px.
          animation.currentTime = 0;
          const track = comet.parentElement!;
          const star = comet.querySelector("svg")!;
          const trackRect = track.getBoundingClientRect();
          const starRect = star.getBoundingClientRect();
          const style = getComputedStyle(comet);
          const sample = (time: number) => {
            animation.currentTime = time;
            const rect = star.getBoundingClientRect();
            return { x: rect.x + rect.width / 2 - trackRect.x, opacity: Number(getComputedStyle(comet).opacity),
              overflow: document.documentElement.scrollWidth > innerWidth };
          };
          return { direction: style.animationDirection, duration: style.animationDuration,
            trackHeight: trackRect.height, starWidth: starRect.width, starHeight: starRect.height,
            width: trackRect.width, overflowX: getComputedStyle(track).overflowX,
            overflowY: getComputedStyle(track).overflowY,
            samples: [0, 300, 625, 1250, 1875, 2200, 2499, 2500, 3125, 4375].map(sample) };
        }));
      });
      for (const { samples, ...geometry } of results) {
        expect(geometry.direction).toBe("normal");
        expect(geometry.duration).toBe("2.5s");
        expect(geometry.trackHeight).toBe(4);
        expect(geometry.starWidth).toBe(13);
        expect(geometry.starHeight).toBe(14);
        expect(geometry.overflowX).toBe("clip");
        expect(geometry.overflowY).toBe("visible");
        for (let i = 1; i < 7; i++) expect(samples[i].x).toBeGreaterThan(samples[i - 1].x);
        expect(samples[0].x).toBeLessThan(2);
        expect(samples[6].x).toBeGreaterThan(geometry.width - 2);
        expect(samples[0].opacity).toBe(0);
        expect(samples[3].opacity).toBe(1);
        expect(samples[6].opacity).toBeLessThan(0.01);
        expect(samples[7].opacity).toBe(0);
        expect(samples[8].x).toBeCloseTo(samples[2].x, 1);
        expect(samples[9].x).toBeCloseTo(samples[4].x, 1);
        expect(samples.every(sample => !sample.overflow)).toBe(true);
      }
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const progress of await page.getByRole("progressbar").all()) {
      expect(await progress.getAttribute("aria-valuenow")).toBeNull();
      if (await progress.evaluate(el => el.classList.contains("starlight-waiting-star"))) {
        await expect(progress.locator("svg")).toHaveCSS("animation-name", "none");
        continue;
      }
      await expect(progress.locator(".starlight-track-comet")).toHaveCSS("animation-name", "none");
      await expect(progress.locator(".starlight-track-comet")).toHaveCSS("opacity", "1");
    }
  });
}
