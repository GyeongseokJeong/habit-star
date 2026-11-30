import assert from "node:assert/strict";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const mobileRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const resources = resolve(mobileRoot, "native/launch/res");

export function patchLaunchManifest(manifest) {
  // Only the launcher Activity gets the splash theme. Keep every other
  // activity, application theme, widget, notification and intent unchanged.
  const activity = /<activity\b[^>]*\bandroid:name="\.MainActivity"[^>]*>/g;
  const matches = manifest.match(activity) ?? [];
  assert.equal(matches.length, 1, "Expected one MainActivity declaration");
  const theme = /\bandroid:theme="@style\/(?:AppTheme\.NoActionBarLaunch|Byeolharu\.LaunchTheme)"/g;
  assert.equal((matches[0].match(theme) ?? []).length, 1, "Unexpected MainActivity launch theme");
  return manifest.replace(activity, (tag) =>
    tag.replace(theme, 'android:theme="@style/Byeolharu.LaunchTheme"'));
}

export function applyLaunchScreen(appMainPath) {
  const manifestPath = join(appMainPath, "AndroidManifest.xml");
  const before = readFileSync(manifestPath, "utf8");
  const after = patchLaunchManifest(before);
  cpSync(resources, join(appMainPath, "res"), { recursive: true });
  if (after !== before) writeFileSync(manifestPath, after);
}
