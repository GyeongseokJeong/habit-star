// Keep an encrypted, content-addressed release record outside Git after decryption.
// The upload certificate is checked against the independent, versioned Play pin.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { constants, copyFileSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

process.umask(0o077);
const [download, archive, commit, run] = process.argv.slice(2);
assert.ok(download && archive && /^[0-9a-f]{40}$/.test(commit) && /^[1-9][0-9]*$/.test(run),
  "Usage: archive.mjs DOWNLOAD_DIR ARCHIVE_DIR EXPECTED_MAIN_SHA RUN_ID");
const dir = dirname(fileURLToPath(import.meta.url));
const pin = join(dir, "play-upload.sha256");
const plain = join(download, "byeolharu-internal.aab");
const sealed = plain + ".cms";
const sum = bytes => createHash("sha256").update(bytes).digest("hex");
execFileSync("java", [join(dir,"VerifyPlayBundle.java"),plain,pin], {stdio:"inherit"});
const embedded = execFileSync("unzip", ["-p", plain, "base/assets/public/build-info.json"]);
const meta = JSON.parse(embedded);
assert.equal(meta.applicationId, "app.byeolharu.android");
assert.equal(meta.variant, "release");
assert.equal(meta.sourceSha, commit);
assert.ok(Number.isSafeInteger(meta.versionCode) && meta.versionCode > 0);
assert.match(meta.version, /^\d+\.\d+\.\d+$/);
assert.ok(embedded.equals(readFileSync(join(download, "build-info.json"))));
const cert = readFileSync(pin);
assert.ok(cert.equals(readFileSync(join(download, "upload-certificate.sha256"))));
const fileHash = sum(readFileSync(plain));
const sums = fileHash + "  byeolharu-internal.aab\n" + sum(embedded) + "  build-info.json\n" +
  sum(cert) + "  upload-certificate.sha256\n";
assert.equal(readFileSync(join(download,"SHA256SUMS"), "utf8"), sums);
mkdirSync(archive,{recursive:true,mode:0o700});
const root = realpathSync(archive);
const within = relative(resolve(dir,"../../.."),root);
assert.ok(within === ".." || within.startsWith("../") || isAbsolute(within), "Keep the archive outside the checkout");
const dest = join(root, String(meta.versionCode) + "-" + commit.slice(0,12) + "-" + run);
mkdirSync(dest, { mode:0o700 });
copyFileSync(sealed, join(dest,"byeolharu-internal.aab.cms"), constants.COPYFILE_EXCL);
for (const file of ["build-info.json","upload-certificate.sha256","SHA256SUMS"]) {
  copyFileSync(join(download,file),join(dest,file),constants.COPYFILE_EXCL);
}
writeFileSync(join(dest,"release.json"), JSON.stringify({
  ...meta, uploadCertificateSha256: cert.toString().trim(), aabSha256: fileHash,
  encryptedSha256: sum(readFileSync(sealed)), workflowRunId:run,
  archivedAt:new Date().toISOString(), publication:"unconfirmed",
},null,2)+"\n", { flag:"wx" });
console.log("Encrypted archive verified and saved:", dest);
