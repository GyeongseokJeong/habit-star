// Node 24 can load the same TypeScript validator that Android actually uses.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";
import { updateFeatures } from "../../lib/habits/native-app-update.ts";

const origin = "https://localhost";
const { siteOrigin } = JSON.parse(readFileSync(new URL("../public-auth-config.json", import.meta.url)));
assert.match(siteOrigin, /^https:\/\/[a-z0-9.-]+$/);

export async function checkPlayNotice(code, approved, request = fetch) {
  assert.ok(Number.isSafeInteger(code) && code > 0 && code <= 2100000000, "Invalid signed versionCode");
  const expected = updateFeatures(approved, code);
  assert.ok(expected, "main must contain three valid update notes for signed versionCode " + code);
  const response = await request(siteOrigin + "/android-update.json", {
    headers: { Origin: origin },
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(3500),
  });
  assert.ok(response.ok && !response.redirected, "Notice request failed or redirected");
  assert.equal(response.headers.get("access-control-allow-origin"), origin, "Android origin missing");
  assert.ok(!response.headers.has("access-control-allow-credentials"), "Unexpected credential support");
  const live = updateFeatures(await response.json(), code);
  assert.ok(live, "Live notice is missing, invalid or for another version");
  assert.ok(isDeepStrictEqual(live, expected), "Live copy differs from main");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [rawCode, approvedFile = "public/android-update.json"] = process.argv.slice(2);
  assert.match(rawCode ?? "", /^[1-9][0-9]{0,9}$/, "Pass the signed Play versionCode");
  const approved = JSON.parse(readFileSync(approvedFile, "utf8"));
  try {
    await checkPlayNotice(Number(rawCode), approved);
  } catch (error) {
    if (error.name !== "TimeoutError") throw error;
    console.warn("Notice exceeded Android's 3.5s limit. Retrying once.");
    await checkPlayNotice(Number(rawCode), approved);
  }
  console.log("Play notice matches main and signed versionCode " + rawCode);
}
