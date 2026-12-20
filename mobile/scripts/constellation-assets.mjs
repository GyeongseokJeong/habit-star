import assert from "node:assert/strict";
import { cpSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { publicArtworkMasters, runtimeArtworkPaths } from "../../scripts/collection-catalog.mjs";

// The artwork catalog drives both the UI and the Android artifact contract.
export const CONSTELLATION_MASTER_ASSETS = publicArtworkMasters();
export const CONSTELLATION_RUNTIME_ASSETS = [...runtimeArtworkPaths(),
  ...["spring", "summer", "autumn", "winter"].map(name => "assets/recap/" + name + ".webp"),
];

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
