import assert from "node:assert/strict";
import test from "node:test";
import { checkPlayNotice } from "../check-play-notice.mjs";

const copy = { versionCode: 12, features: [1, 2, 3].map(n => ({ title: "변경 " + n, description: "안내" })) };
const origin = "https://localhost";
const cors = { "Access-Control-Allow-Origin": origin };
const reply = (body, headers = cors) => async () => Response.json(body, { headers });

test("Play probes the Android public URL without credentials or redirects", async () => {
  await checkPlayNotice(12, copy, async (url, init) => {
    assert.match(url, /^https:\/\/[a-z0-9.-]+\/android-update\.json$/);
    assert.equal(init.headers.Origin, origin);
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    assert.equal(init.cache, "no-store");
    assert.ok(init.signal instanceof AbortSignal);
    return reply(copy)();
  });
});

test("a stale main, a stale deployment, or the same version with different copy blocks upload", async () => {
  for (const code of [0, 12.5, "12", undefined, 2100000001, 13])
    await assert.rejects(checkPlayNotice(code, copy, reply(copy)), /versionCode/);
  for (const bad of [
    { ...copy, versionCode: 10 },
    { ...copy, features: copy.features.slice(1) },
    ...[{title: " "}, {title: "a".repeat(25)}, {description: "a".repeat(81)}].map(patch =>
      ({ ...copy, features: copy.features.map(row => ({ ...row, ...patch })) })),
  ]) {
    await assert.rejects(checkPlayNotice(12, bad, reply(copy)), /main/);
    await assert.rejects(checkPlayNotice(12, copy, reply(bad)), /Live notice/);
  }
  await assert.rejects(checkPlayNotice(12, copy, reply({ ...copy, features: [...copy.features].reverse() })), /differs/);
});

test("timeout, HTTP failure, HTML fallback and unsafe CORS cannot mark a release ready", async () => {
  for (const request of [
    async () => { throw new Error("timeout"); },
    async () => new Response("", { status: 503 }),
    async () => new Response("<html>", { headers: cors }),
    reply(copy, {}),
    reply(copy, { "Access-Control-Allow-Origin": "*" }),
    reply(copy, { ...cors, "Access-Control-Allow-Credentials": "true" }),
  ]) await assert.rejects(checkPlayNotice(12, copy, request));
});
