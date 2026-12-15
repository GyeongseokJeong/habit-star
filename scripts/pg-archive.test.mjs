import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, statSync, symlinkSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "hs-drill-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "keys"));
  const key = join(dir, "keys", "key");
  writeFileSync(key, randomBytes(32), { mode: 0o600 });
  const file = join(dir, "archive");
  const data = Buffer.concat([Buffer.from("PGDMP synthetic-private-marker"), randomBytes(160000)]);
  const run = (action, input = data, path = file, secret = key) =>
    spawnSync(process.execPath, [join(import.meta.dirname, "pg-archive.mjs"), action, secret, path], { input });
  return { file, key, run, data };
}

test("private archive roundtrip, random nonce, no overwrite", t => {
  const { file, key, run, data } = fixture(t);
  assert.equal(run("seal").status, 0);
  const sealed = readFileSync(file);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(sealed.includes("synthetic-private-marker"), false);
  assert.equal(run("seal", data, file + ".next").status, 0);
  assert.notDeepEqual(readFileSync(file + ".next"), sealed);
  assert.notEqual(run("seal").status, 0);
  assert.deepEqual(readFileSync(file), sealed);
  assert.deepEqual(run("open").stdout, data);
  assert.notEqual(run("seal", data, key + ".next").status, 0);
});

test("wrong key, header, nonce, ciphertext, tag, truncation release zero bytes", t => {
  const { file, key, run } = fixture(t);
  assert.equal(run("seal").status, 0);
  const sealed = readFileSync(file);
  function reject() {
    const result = run("open");
    assert.equal(result.status, 1);
    assert.equal(result.stdout.length, 0);
    assert.equal(result.stderr.includes("synthetic-private-marker"), false);
  }
  for (const i of [0, 14, 60, sealed.length - 1]) {
    const edited = Buffer.from(sealed);
    edited[i] ^= 1;
    writeFileSync(file, edited);
    reject();
  }
  writeFileSync(file, sealed.subarray(0, -1));
  reject();
  writeFileSync(file, sealed);
  writeFileSync(key, randomBytes(32));
  reject();
});

test("reject raw SQL, weak or linked keys, and repository destinations", t => {
  const { file, key, run, data } = fixture(t);
  assert.equal(run("seal", "select 1").status, 1);
  assert.equal(run("seal", data, join(import.meta.dirname, "fixture.invalid")).status, 1);
  symlinkSync(key, key + ".link");
  assert.equal(run("seal", data, file, key + ".link").status, 1);
  chmodSync(key, 0o644);
  assert.equal(run("seal").status, 1);
  chmodSync(key, 0o600);
  writeFileSync(key, "short");
  assert.equal(run("seal").status, 1);
});
