// Run before installing any dependencies. Never echo detected values or file contents.
import { execFileSync } from "node:child_process";
import { readFileSync, lstatSync } from "node:fs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

export function signingMaterial(name, bytes) {
  if (/(?:^|\/)(?:[^/]+\.(?:jks|p12|pfx|keystore|jceks|key|pem|der|aab|apk)(?:\..*)?|(?:key|keystore)\.properties|[^/]*(?:upload-key-password|signing-password)[^/]*)$/i.test(name)) return true;
  if (["feedfeed", "cececece"].includes(bytes.subarray(0, 4).toString("hex"))) return true;
  // PKCS#12 PFX v3, with a PKCS#7 authSafe.
  if (bytes.subarray(0, 32).includes(Buffer.from("06092a864886f70d0107", "hex")) && bytes[0] === 0x30) return true;
  if (bytes.subarray(0, 512).includes(0)) return false;
  const text = bytes.toString("utf8");
  return /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----\s+[a-zA-Z0-9+/]/.test(text) ||
    /(?:ANDROID_UPLOAD_KEYSTORE_BASE64|KEYSTORE_B64)\s*[:=]\s*["']?[A-Za-z0-9+/]{100,}/.test(text) ||
    /(?:MII[A-Za-z0-9+/]{4,20}Aw|\/u3\+7Q)[A-Za-z0-9+/]{800,}/.test(text);
}

export function checkWorkflow(name, text) {
  for (const hit of text.matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)) {
    assert.ok(/^[a-z0-9._/-]+@[a-f0-9]{40}$/i.test(hit[1]), "Unpinned action in " + name);
  }
  const android = name === ".github/workflows/android-poc.yml";
  const index = android ? text.indexOf("\n  sign-internal:") : -1;
  const ordinary = index < 0 ? text : text.slice(0, index);
  assert.doesNotMatch(ordinary, /ANDROID_UPLOAD_|play-internal\b/, "Play credentials outside protected job");
  if (!android) return;
  assert.ok(index > 0);
  const job = text.slice(index);
  assert.match(job, /if: github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/main' && inputs\.sign_internal && github\.actor == github\.repository_owner/);
  assert.match(job, /environment: play-internal/);
  assert.match(job, /persist-credentials: false/);
  assert.match(job, /contents: read/);
  assert.doesNotMatch(job, /: write|pull_request_target|set -x|upload-artifact@v/);
  assert.equal((job.match(/secrets\.ANDROID_UPLOAD_/g) || []).length, 4);
  assert.match(job, /delivery\.sh seal byeolharu-internal\.aab/);
  const files = job.slice(job.lastIndexOf("path: |")).split("if-no-files-found:")[0];
  assert.deepEqual(files.trim().split(/\s+/).slice(2), [
    "byeolharu-internal.aab.cms", "upload-certificate.sha256", "build-info.json", "SHA256SUMS",
  ]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = execFileSync("git", ["ls-files", "-z"], {encoding:"utf8"}).split("\0").filter(Boolean);
  let flagged = 0;
  for (const name of files) {
    if (!lstatSync(name).isFile()) continue;
    const file = readFileSync(name);
    if (signingMaterial(name, file)) flagged++;
    if (/^\.github\/workflows\/[^/]+\.ya?ml$/.test(name)) checkWorkflow(name, file.toString());
  }
  assert.equal(flagged, 0, "Potential signing material tracked. Check staged files privately.");
  console.log("Android signing file and workflow checks passed");
}
