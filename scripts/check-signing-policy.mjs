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
  const play = name === ".github/workflows/android-play.yml";
  const qa = name === ".github/workflows/android-qa.yml";
  for (const hit of text.matchAll(/^\s*(?:-\s*)?uses:\s*(\S+)/gm)) {
    if (play && hit[1] === "./.github/workflows/android-poc.yml") continue;
    assert.ok(/^[a-z0-9._/-]+@[a-f0-9]{40}$/i.test(hit[1]), "Unpinned action in " + name);
  }
  if (!play) assert.doesNotMatch(text, /ANDROID_UPLOAD_|play-internal\b/, "Play credentials outside protected job");
  if (qa) assert.equal((text.match(/environment: android-qa/g) || []).length, 1);
  if (!qa) assert.doesNotMatch(text, /ANDROID_QA_(PASSWORD|KEYSTORE)|environment:\s*android-qa\b/);
  if (!qa && !play) return;
  assert.doesNotMatch(text, /pull_request_target|set -x|secrets: inherit|(?:contents|actions|packages|pull-requests): write|recipient_certificate|\.cms\b/);
  assert.match(text, /persist-credentials: false/);
  assert.match(text, /github\.ref == 'refs\/heads\/main'/);
  const uploads = text.split(/uses: actions\/upload-artifact@/);
  assert.equal(uploads.length, 2, "Single approved delivery artifact only");
  if (qa) {
    assert.ok(uploads[1].includes("path: byeolharu-qa.apk\n"));
    assert.match(text, /^  workflow_run:$/m);
    assert.match(text, /sign-qa:\s+if: >-\s+vars\.BYEOLHARU_QA_SIGNING_ENABLED == 'true' &&/);
    assert.match(text, /environment: android-qa/);
    assert.match(text, /ref: \$\{\{ github\.sha \}\}/);
    assert.match(text, /workflow_run\.head_repository\.full_name == github\.repository/);
    assert.match(text, /qa-source\.mjs[\s\S]*prepare-qa\.sh[\s\S]*secrets\.ANDROID_QA_[\s\S]*qa-apk\.sh[\s\S]*verify-qa\.sh/);
    assert.equal((text.match(/secrets\.ANDROID_QA_/g) || []).length, 2);
    assert.doesNotMatch(text, /id-token:|npm install|npm ci|pnpm |gradlew|ref: .*head_sha|run: .*incoming\//);
    return;
  }
  const index = text.indexOf("\n  sign-internal:");
  assert.ok(index > 0);
  assert.doesNotMatch(text.slice(0,index), /ANDROID_UPLOAD_|environment: play-internal|id-token: write/);
  const check = text.indexOf("\n  verify-play-notice:");
  assert.ok(check > index, "Check the notice separately after signing");
  const job = text.slice(index, check);
  assert.match(job, /persist-credentials: false/);
  assert.match(job, /version_code: \$\{\{ steps\.release\.outputs\.version_code \}\}/);
  const notice = text.slice(check);
  assert.doesNotMatch(notice, /secrets\.|environment:|continue-on-error:/);
  assert.match(notice, /needs: sign-internal/);
  assert.match(notice, /SIGNED_CODE: \$\{\{ needs\.sign-internal\.outputs\.version_code \}\}/);
  assert.match(notice, /run: node mobile\/scripts\/check-play-notice\.mjs "\$SIGNED_CODE"/);
  assert.match(job, /if: github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/main' && inputs\.background_device_acceptance && github\.actor == github\.repository_owner && github\.triggering_actor == github\.repository_owner/);
  assert.match(job, /environment: play-internal/);
  assert.match(job, /actions\/workflows\/ci\.yml\/runs.*conclusion.*success[\s\S]*secrets\.ANDROID_UPLOAD_/);
  assert.doesNotMatch(text, /id-token:|androidpublisher|google-github-actions|play-api|PLAY_SERVICE_ACCOUNT/);
  assert.match(text, /allow_repository_download:[\s\S]*?default: false/);
  assert.match(job, /&& inputs\.allow_repository_download/);
  const paths = uploads[1].split("path: |")[1].split("if-no-files-found:")[0];
  assert.deepEqual(paths.trim().split("\n").map(line => line.trim()), [
    "${{ steps.release.outputs.bundle }}", "SHA256SUMS", "play-receipt.json",
  ]);
  assert.match(uploads[1], /retention-days: 1\s/);
  assert.equal((job.match(/secrets\.ANDROID_UPLOAD_/g) || []).length, 4);
  assert.match(job, /assertNewPlayVersion[\s\S]*secrets\.ANDROID_UPLOAD_[\s\S]*sign-aab\.sh[\s\S]*receipt\.mjs[\s\S]*upload-artifact/);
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
