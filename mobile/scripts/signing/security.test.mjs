import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { signingMaterial, checkWorkflow } from "../../../scripts/check-signing-policy.mjs";
import { androidPackage, readAndroidVersion, assertNewPlayVersion } from "../android-release-version.mjs";
import { fileURLToPath } from "node:url";

test("QA requires Release and its own version counter, without changing production", () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const original = readAndroidVersion(root);
  const old = process.env;
  try {
    process.env = {...old, BYEOLHARU_ANDROID_QA: "1", BYEOLHARU_ANDROID_RELEASE: "1", BYEOLHARU_QA_CODE:"451"};
    assert.equal(androidPackage("release"), "app.byeolharu.android.qa");
    assert.throws(() => androidPackage("debug"));
    assert.equal(readAndroidVersion(root).code, 451);
    delete process.env.BYEOLHARU_QA_CODE;
    assert.throws(() => readAndroidVersion(root));
  } finally { process.env = old; }
  assert.equal(androidPackage("release"), "app.byeolharu.android");
  assert.deepEqual(readAndroidVersion(root), original);
  assert.throws(() => assertNewPlayVersion(original, String(original.code)));
});
test("reject signing material even under another file extension", () => {
  for (const path of ["x.P12","nested/a.jks.b64","key.properties","a.key","b.keystore","a.aab"]) {
    assert.equal(signingMaterial(path, Buffer.alloc(0)), true);
  }
  assert.ok(signingMaterial("a.txt", Buffer.from("feedfeed", "hex")));
  assert.ok(signingMaterial("a.txt", Buffer.from(["-----BEGIN PRIVATE", "KEY-----\nYWJjZA=="].join(" "))));
  assert.ok(signingMaterial("a.txt", Buffer.from("KEYSTORE_B64=" + "A".repeat(170))));
  assert.equal(signingMaterial("play-upload.sha256", Buffer.from("a".repeat(64))), false);
});
test("no tag references, extra credential access or plain Play delivery", () => {
  const path = ".github/workflows/android-poc.yml";
  const yaml = readFileSync(new URL("../../../" + path, import.meta.url), "utf8");
  checkWorkflow(path, yaml);
  for (const bad of [
    yaml.replace(/checkout@[0-9a-f]{40}/,"checkout@v4"),
    yaml.replace("refs/heads/main","refs/heads/other").replaceAll("refs/heads/main","refs/heads/other"),
    yaml.replace("byeolharu-internal.aab.cms", "byeolharu-internal.aab"),
    yaml.replace("play-internal\n","staging\n"),
    "environment: play-internal\n"+yaml,
  ]) assert.throws(() => checkWorkflow(path,bad));
});
