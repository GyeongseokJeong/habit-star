import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { sourceBuildInfo } from "./build-info.mjs";
import { verifyStagedConstellationAssets } from "./constellation-assets.mjs";

const root = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const out = resolve(root, "mobile/www-packaged-guest");
const path = resolve(out, "build-info.json");
assert.ok(existsSync(path), "Missing build-info.json");
const expected = sourceBuildInfo(root, true);
assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), expected);
assert.equal(existsSync(resolve(out, "widget-cold-runtime.js")), true, "Cold runtime/capability mismatch");
assert.equal(existsSync(resolve(out, "background-backup-runtime.js")), expected.backgroundBackup !== "disabled", "Background backup asset must match build capability");
for (const file of ["app.js", "app.css", "index.html", "offline-maintenance-runtime.js"]) {
  assert.ok(existsSync(resolve(out, file)), "Missing Android bundled asset " + file);
}
verifyStagedConstellationAssets(resolve(root, "public"), out);
if (process.env.CI === "true") {
  assert.notEqual(sourceBuildInfo(root, true).sourceSha, "unknown", "CI must stamp the checked-out Git SHA");
}
console.log("PASS: packaged UI and build-info.json match checked-out source");
