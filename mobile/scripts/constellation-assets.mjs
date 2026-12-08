import assert from "node:assert/strict";
import { cpSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const stages = Array.from({ length: 6 }, (_, i) => `stage-0${i + 1}`);

// Keep the approved masters in public for the existing web/artwork handoff.
// Only these source PNGs are excluded from the Android package.
export const CONSTELLATION_MASTER_ASSETS = stages.map(stage =>
  `assets/constellation/originals/${stage}.png`);
export const CONSTELLATION_RUNTIME_ASSETS = stages.flatMap(stage => [
  `assets/constellation/${stage}.webp`,
  `assets/home-constellation/${stage}.webp`,
]);

export function copyAndroidPublicAssets(publicRoot, out) {
  const source = resolve(publicRoot);
  const masters = new Set(CONSTELLATION_MASTER_ASSETS.map(file => resolve(source, file)));
  cpSync(source, out, { recursive: true, filter: path => !masters.has(resolve(path)) });
}

export function verifyStagedConstellationAssets(publicRoot, out) {
  for (const file of CONSTELLATION_MASTER_ASSETS) {
    assert.ok(!existsSync(resolve(out, file)), "Unexpected packaged artwork master: " + file);
  }
  for (const file of CONSTELLATION_RUNTIME_ASSETS) {
    const source = readFileSync(resolve(publicRoot, file));
    assert.ok(source.length > 0, "Empty runtime artwork: " + file);
    assert.ok(source.equals(readFileSync(resolve(out, file))), "Missing or altered staged artwork: " + file);
  }
}
