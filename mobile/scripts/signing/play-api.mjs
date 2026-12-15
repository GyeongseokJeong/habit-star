// Android Publisher v3. No external packages, permanent Google key, or production track.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, appendFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {assertNewPlayVersion} from "../android-release-version.mjs";
const pkg = "app.byeolharu.android";
const api = "https://androidpublisher.googleapis.com";
const edits = "/androidpublisher/v3/applications/" + pkg + "/edits";
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

async function request(url, method, bearer, body, call = fetch) {
  const binary = Buffer.isBuffer(body);
  const headers = {};
  if (bearer) headers.Authorization = "Bearer " + bearer;
  if (body !== undefined) headers["Content-Type"] = binary ? "application/octet-stream" : "application/json";
  const response = await call(url, {
    method, headers, redirect: "error", signal: AbortSignal.timeout(binary ? 180000 : 30000),
    body: binary ? body : JSON.stringify(body),
  });
  // Never print request headers, response bodies, or the OIDC request URL.
  if (!response.ok) throw Error(new URL(url).hostname + " " + method + " failed (HTTP " + response.status + ")");
  if (method !== "DELETE") return response.json();
}

export async function publisher(env, call = fetch) {
  const provider = env.PLAY_WIF_PROVIDER;
  const service = env.PLAY_SERVICE_ACCOUNT;
  assert.match(provider ?? "", /^projects\/[0-9]+\/locations\/global\/workloadIdentityPools\/[a-z0-9-]+\/providers\/[a-z0-9-]+$/, "Configure PLAY_WIF_PROVIDER");
  assert.match(service ?? "", /^[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com$/, "Configure PLAY_SERVICE_ACCOUNT");
  const audience = "//iam.googleapis.com/" + provider;
  const oidc = new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
  if (oidc.protocol !== "https:" || !oidc.hostname.endsWith(".actions.githubusercontent.com") ||
      !env.ACTIONS_ID_TOKEN_REQUEST_TOKEN) throw Error("GitHub OIDC required");
  oidc.searchParams.set("audience", audience);
  const jwt = await request(oidc, "GET", env.ACTIONS_ID_TOKEN_REQUEST_TOKEN, undefined, call);
  if (!jwt?.value) throw Error("Missing GitHub ID token");
  const sts = await request("https://sts.googleapis.com/v1/token", "POST", null, {
    audience, grantType: "urn:ietf:params:oauth:grant-type:token-exchange",
    requestedTokenType: "urn:ietf:params:oauth:token-type:access_token",
    subjectTokenType: "urn:ietf:params:oauth:token-type:jwt", subjectToken: jwt.value,
    scope: "https://www.googleapis.com/auth/cloud-platform",
  }, call);
  if (!sts?.access_token) throw Error("Missing Google federated access");
  const credentials = await request("https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/" +
    service + ":generateAccessToken", "POST", sts.access_token, {
    scope: ["https://www.googleapis.com/auth/androidpublisher"], lifetime: "900s",
  }, call);
  if (!credentials?.accessToken) throw Error("Missing Play access");
  return (method, path, body) => request(api + path, method, credentials.accessToken, body, call);
}

function editPath(id) {
  assert.match(id, /^[0-9A-Za-z_-]+$/);
  return edits + "/" + id;
}
export async function plan(client, info, onOpen) {
  assert.equal(info.applicationId, pkg);
  assert.equal(info.variant, "release");
  const {id} = await client("POST", edits, {});
  const path = editPath(id);
  onOpen(id);
  const {tracks} = await client("GET", path + "/tracks");
  const {bundles = []} = await client("GET", path + "/bundles");
  const {apks = []} = await client("GET", path + "/apks");
  const target = tracks.filter(t => t.track === "internal");
  assert.equal(target.length, 1, "Expected an existing Play internal track");
  assert.ok((target[0].releases ?? []).every(r => r.status === "completed"),
    "Existing internal draft, staged or halted release. Review it in Play Console first.");
  const codes = [...bundles, ...apks].map(x => x.versionCode).concat(
    tracks.flatMap(t => (t.releases ?? []).flatMap(r => r.versionCodes ?? [])));
  assert.ok(codes.length && codes.every(v => /^[1-9][0-9]*$/.test(String(v))),
    "No reliable prior Play version available");
  const highest = String(Math.max(...codes.map(Number)));
  assertNewPlayVersion({code: info.versionCode, name: info.version}, highest);
  return highest;
}

export async function uploadDraft(client, id, bytes, info) {
  const path = editPath(id);
  const code = String(info.versionCode);
  const hash = digest(bytes);
  const result = await client("POST", "/upload" + path + "/bundles?uploadType=media", bytes);
  assert.equal(String(result.versionCode), code, "Unexpected Play version");
  assert.equal(result.sha256?.toLowerCase(), hash, "Play received different bytes");
  const track = await client("PUT", path + "/tracks/internal", {
    track: "internal", releases: [{name: info.version + " (" + code + ")", versionCodes: [code], status: "draft"}],
  });
  assert.equal(track.track, "internal");
  const candidates = track.releases.filter(r => r.versionCodes?.includes(code));
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].status, "draft");
  assert.deepEqual(candidates[0].versionCodes, [code]);
  await client("POST", path + ":validate");
  // Never retry an ambiguous commit. Check Play Console before starting another run.
  await client("POST", path + ":commit");
  return hash;
}

async function main(mode, env) {
  const state = join(env.RUNNER_TEMP, "play-edit-id");
  if (mode === "cancel" && !existsSync(state)) return;
  const client = await publisher(env);
  if (mode === "cancel") {
    await client("DELETE", editPath(readFileSync(state, "utf8")));
    unlinkSync(state);
    return;
  }
  const info = JSON.parse(readFileSync("unsigned/build-info.json"));
  assert.equal(info.sourceSha, env.GITHUB_SHA);
  if (mode === "plan") {
    const max = await plan(client, info, id => writeFileSync(state, id, {mode:0o600,flag:"wx"}));
    appendFileSync(env.GITHUB_ENV, "PLAY_MAX_VERSION_CODE=" + max + "\n");
    return;
  }
  assert.equal(mode, "upload");
  const hash = await uploadDraft(client, readFileSync(state,"utf8"), readFileSync("byeolharu-internal.aab"), info);
  unlinkSync(state);
  const receipt = {
    applicationId: pkg, track: "internal", status: "draft", versionCode: info.versionCode, version: info.version,
    sourceSha: info.sourceSha, runId:env.GITHUB_RUN_ID, attempt:env.GITHUB_RUN_ATTEMPT,
    signedSha256: hash, uploadCertificateSha256: readFileSync("mobile/scripts/signing/play-upload.sha256","utf8").trim(),
    savedAt: new Date().toISOString(),
  };
  const data = JSON.stringify(receipt, null, 2) + "\n";
  writeFileSync("play-receipt.json", data, {flag:"wx"});
  appendFileSync(env.GITHUB_STEP_SUMMARY, "### Google Play · internal draft\n\n    " + data.trim().replaceAll("\n","\n    ") + "\n");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv[2], process.env).catch(error => {
    console.error("Play " + process.argv[2] + " stopped.", error.message);
    process.exitCode = 1;
  });
}
