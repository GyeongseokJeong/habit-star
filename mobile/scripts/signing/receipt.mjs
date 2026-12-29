// The owner uploads the signed file. CI never records an unconfirmed Play release.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync, writeFileSync, copyFileSync, appendFileSync, constants} from "node:fs";
import {execFileSync} from "node:child_process";
import {fileURLToPath, pathToFileURL} from "node:url";
import {assertNewPlayVersion, validateAndroidVersion} from "../android-release-version.mjs";

export function buildReceipt(info, env, fileHash, pin) {
  assert.equal(info.applicationId, "app.byeolharu.android");
  assert.equal(info.variant, "release");
  assert.match(info.sourceSha, /^[a-f0-9]{40}$/);
  assert.equal(info.sourceSha, env.GITHUB_SHA);
  const version = validateAndroidVersion({name:info.version, code:info.versionCode});
  assertNewPlayVersion(version,env.PLAY_MAX_VERSION_CODE);
  for (const value of [env.GITHUB_RUN_ID,env.GITHUB_RUN_ATTEMPT]) assert.match(value,/^[1-9][0-9]*$/);
  for (const hash of [pin,fileHash]) assert.match(hash,/^[a-f0-9]{64}$/);
  return {
    status:"signed", playUpload:"unconfirmed", package:info.applicationId,
    effectsStore:info.effectsStore ?? "off",
    version:version.name, versionCode:version.code, sourceSha:info.sourceSha,
    runId:env.GITHUB_RUN_ID, attempt:env.GITHUB_RUN_ATTEMPT, signedSha256:fileHash,
    uploadCertificateSha256:pin, signedAt:new Date().toISOString(),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const input="byeolharu-internal.aab";
  const pin=fileURLToPath(new URL("./play-upload.sha256",import.meta.url));
  const verifier=fileURLToPath(new URL("./VerifyPlayBundle.java",import.meta.url));
  execFileSync("java",[verifier,input,pin],{stdio:"inherit"});
  const meta=execFileSync("unzip",["-p",input,"base/assets/public/build-info.json"]);
  assert.ok(meta.equals(readFileSync("unsigned/build-info.json")));
  const hash=createHash("sha256").update(readFileSync(input)).digest("hex");
  const receipt=buildReceipt(JSON.parse(meta),process.env,hash,readFileSync(pin,"utf8").trim());
  const file="byeolharu-" + receipt.version + "-" + receipt.versionCode + ".aab";
  copyFileSync(input,file,constants.COPYFILE_EXCL);
  const json=JSON.stringify({...receipt,file},null,2)+"\n";
  writeFileSync("play-receipt.json",json,{flag:"wx"});
  writeFileSync("SHA256SUMS",hash + "  " + file + "\n",{flag:"wx"});
  appendFileSync(process.env.GITHUB_OUTPUT,"bundle=" + file + "\nversion_code=" + receipt.versionCode + "\n");
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, "### Signed AAB · wait for all release checks before manual upload\n\n    "+json.trim().replaceAll("\n","\n    ")+"\n");
}
