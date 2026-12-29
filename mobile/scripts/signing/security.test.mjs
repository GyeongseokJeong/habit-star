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

test("only protected delivery workflows access their own key and upload approved artifacts", () => {
  for (const kind of ["poc","qa","play"]) {
    const path = ".github/workflows/android-" + kind + ".yml";
    const yaml = readFileSync(new URL("../../../" + path, import.meta.url), "utf8");
    checkWorkflow(path, yaml);
    const bad = [yaml.replace(/checkout@[0-9a-f]{40}/,"checkout@v4"),
      "environment: play-internal\n"+yaml,"environment: android-qa\n"+yaml];
    if (kind !== "poc") bad.push(yaml.replaceAll("refs/heads/main","refs/heads/other"),
      yaml.replace("persist-credentials: false","persist-credentials: true"));
    if (kind === "play") bad.push(yaml.replace("needs.sign-internal.outputs.version_code", "github.run_number"),
      yaml.replace("check-play-notice.mjs", "skipped.mjs"), yaml.replaceAll("ci.yml/runs", "other.yml/runs"), yaml.replace("play-receipt.json", "untrusted.key"), yaml.replace("retention-days: 1", "retention-days: 14"), yaml.replaceAll("inputs.allow_repository_download", "true"),
      yaml.replace("environment: play-internal","environment: staging"),yaml.replace("receipt.mjs","never.mjs"), "id-token: write\n" + yaml);
    if (kind === "qa") bad.push(yaml.replace("vars.BYEOLHARU_QA_SIGNING_ENABLED","true"), yaml.replace("github.sha","github.event.workflow_run.head_sha"),
      yaml.replace("qa-source.mjs","unchecked.mjs"), yaml.replace("path: byeolharu-qa.apk","path: ."));
    for (const broken of bad) assert.throws(() => checkWorkflow(path, broken));
  }
});
