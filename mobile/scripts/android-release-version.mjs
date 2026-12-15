import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const ANDROID_APPLICATION_IDS = Object.freeze({
  debug: "io.github.gyeongseokjeong.byeolharu.packagedgueststep9",
  release: "app.byeolharu.android",
});

export const QA_PACKAGE = "app.byeolharu.android.qa";

// QA is a non-debuggable release APK with its own Android sandbox and update counter.
export function isQa(variant, flag = process.env.BYEOLHARU_ANDROID_QA) {
  assert.ok(flag === undefined || flag === "0" || flag === "1", "Invalid QA flag");
  if (flag !== "1") return false;
  assert.equal(variant, "release", "QA requires a Release build");
  return true;
}

export function androidPackage(variant) {
  return isQa(variant) ? QA_PACKAGE : ANDROID_APPLICATION_IDS[variant];
}

export function validateAndroidVersion(value) {
  assert.ok(value && typeof value === "object" && !Array.isArray(value), "Expected Android version object");
  assert.ok(Number.isSafeInteger(value.code) && value.code > 0 && value.code <= 2100000000, "Invalid Android versionCode");
  assert.ok(typeof value.name === "string" && /^\d+\.\d+\.\d+$/.test(value.name), "Expected a numeric Android versionName");
  return Object.freeze({ code: value.code, name: value.name });
}

export function readAndroidVersion(mobileRoot) {
  const base = validateAndroidVersion(JSON.parse(readFileSync(resolve(mobileRoot, "release-version.json"), "utf8")));
  if (process.env.BYEOLHARU_PLAY_SEQUENCE) {
    assert.ok(androidVariant() === "release" && !isQa("release"), "Play requires a production build");
    return playVersion(base, process.env.BYEOLHARU_PLAY_SEQUENCE, process.env.BYEOLHARU_PLAY_NAME, process.env.PLAY_MAX_VERSION_CODE);
  }
  if (!isQa(androidVariant())) return base;
  const code = process.env.BYEOLHARU_QA_CODE;
  assert.match(code ?? "", /^[1-9][0-9]*$/, "QA requires its own build number");
  return validateAndroidVersion({ name: base.name, code: Number(code) });
}

export function androidVariant(value = process.env.BYEOLHARU_ANDROID_RELEASE) {
  assert.ok(value === undefined || value === "" || value === "0" || value === "1", "Invalid BYEOLHARU_ANDROID_RELEASE");
  return value === "1" ? "release" : "debug";
}

export function patchGradleVersion(gradle, version) {
  const { code, name } = validateAndroidVersion(version);
  const codeLine = /^(\s*versionCode )\d+(\s*)$/gm;
  const nameLine = /^(\s*versionName )"[^"]+"(\s*)$/gm;
  assert.equal([...gradle.matchAll(codeLine)].length, 1, "Expected one default versionCode");
  assert.equal([...gradle.matchAll(nameLine)].length, 1, "Expected one default versionName");
  return gradle.replace(codeLine, (_, prefix, suffix) => prefix + code + suffix)
    .replace(nameLine, (_, prefix, suffix) => prefix + '"' + name + '"' + suffix);
}

export function assertNewPlayVersion(version, highestUsed) {
  const { code } = validateAndroidVersion(version);
  assert.ok(typeof highestUsed === "string" && /^(?:0|[1-9]\d*)$/.test(highestUsed),
    "Confirm highest previously used Play versionCode (0 only for a confirmed first upload)");
  const highest = Number(highestUsed);
  assert.ok(Number.isSafeInteger(highest) && highest <= 2100000000, "Invalid highest Play versionCode");
  assert.ok(code > highest, "Android versionCode must exceed the highest previously used Play versionCode");
}

// The Play-only workflow has an independent counter. Retrying a run keeps the same version.
export function playVersion(base, sequence, name = "", highest = String(base.code)) {
  validateAndroidVersion(base);
  assert.match(sequence, /^[1-9][0-9]*$/);
  assert.match(highest, /^[1-9][0-9]{0,9}$/);
  assert.ok(Number(highest) >= base.code, "Check the maximum Play code against the baseline");
  const n = Math.max(Number(sequence), Number(highest) - base.code + 1);
  const [major, minor, patch] = base.name.split(".");
  const next = Number(patch) + n;
  assert.ok(Number.isSafeInteger(next));
  return validateAndroidVersion({code: base.code + n, name: name || [major, minor, next].join(".")});
}
