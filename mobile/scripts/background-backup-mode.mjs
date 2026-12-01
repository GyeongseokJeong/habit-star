import assert from "node:assert/strict";

// Explicitly opt in only for a non-debuggable, test-signed Release APK.
// Normal Release builds/Play signing remain disabled pending device acceptance.
export function backgroundBackupMode(variant, candidate = process.env.BYEOLHARU_BACKGROUND_RELEASE_CANDIDATE) {
  assert.ok(["debug", "release"].includes(variant), "Invalid Android variant");
  assert.ok(candidate === undefined || candidate === "0" || candidate === "1", "Invalid background candidate flag");
  assert.ok(candidate !== "1" || variant === "release", "Background candidate requires Release");
  return variant === "debug" ? "debug" : candidate === "1" ? "release-candidate" : "disabled";
}

export function validateBackgroundBackupMode(variant, mode) {
  assert.ok(variant === "debug" ? mode === "debug" :
    variant === "release" && ["disabled", "release-candidate"].includes(mode), "Invalid background backup mode");
  return mode;
}
