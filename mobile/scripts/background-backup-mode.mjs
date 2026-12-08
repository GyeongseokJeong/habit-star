import assert from "node:assert/strict";

// Standard Release includes the existing bounded worker. Explicit 0 is a
// build-time rollback option; it never changes records or the foreground sync.
export function backgroundBackupMode(variant, enabled = process.env.BYEOLHARU_BACKGROUND_RELEASE_ENABLED) {
  assert.ok([ "debug", "release" ].includes(variant), "Invalid Android variant");
  assert.equal(process.env.BYEOLHARU_BACKGROUND_RELEASE_CANDIDATE, undefined, "Retired background candidate flag");
  assert.ok(enabled === undefined || enabled === "0" || enabled === "1", "Invalid background release flag");
  assert.ok(enabled !== "1" || variant === "release", "Background release flag requires Release");
  return variant === "debug" ? "debug" : enabled === "0" ? "disabled" : "release-enabled";
}

export function validateBackgroundBackupMode(variant, mode) {
  assert.ok(variant === "debug" ? mode === "debug" :
    variant === "release" && ["disabled", "release-enabled"].includes(mode), "Invalid background backup mode");
  return mode;
}
