import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { resolve } from "node:path";

// Run the actual TypeScript adapter with a fake native transport, not a
// simulated MediaStore. Actual gallery writes still require Android QA.
const { outputFiles } = await build({
  entryPoints: [resolve(import.meta.dirname, "../packaged-guest/native-starlight-save.ts")],
  bundle: true, write: false, format: "esm", platform: "node",
  plugins: [{
    name: "fake-capacitor",
    setup(builder) {
      builder.onResolve({ filter: /^@capacitor\/(core|filesystem|share)$/ }, args => ({ path: args.path, namespace: "native-mock" }));
      builder.onLoad({ filter: /.*/, namespace: "native-mock" }, args => ({
        contents: args.path.endsWith("/core")
          ? 'export const registerPlugin = name => { if (name !== "ByeolharuStarlightSave") throw Error(name); return { save: options => globalThis.starlightTransport.save(options) }; }'
          : args.path.endsWith("/filesystem")
            ? 'export const Directory = { Cache: "CACHE" }; export const Filesystem = { writeFile: options => globalThis.starlightTransport.writeFile(options), deleteFile: options => globalThis.starlightTransport.deleteFile(options) };'
            : 'export const Share = { share: () => { throw new Error("Unexpected sharing"); } };',
      }));
    },
  }],
});
const { saveStarlightPngOnAndroid } = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
globalThis.FileReader = class {
  readAsDataURL(blob) {
    blob.arrayBuffer().then(bytes => {
      this.result = "data:" + blob.type + ";base64," + Buffer.from(bytes).toString("base64");
      this.onload();
    }, () => this.onerror());
  }
};
const png = new Blob([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], { type: "image/png" });
const filename = "byeolharu-starlight-stage-1.png";

function fixture({ destination = "gallery", failWrite = false, failSave = false, failDelete = false } = {}) {
  const calls = [];
  const staged = new Map();
  globalThis.starlightTransport = {
    async writeFile(options) {
      calls.push(["write", options]);
      if (failWrite) throw Error("disk full");
      staged.set(options.path, options.data);
    },
    async save(options) {
      calls.push(["save", options]);
      assert.equal(staged.get(options.cacheName), Buffer.from(await png.arrayBuffer()).toString("base64"));
      if (failSave) throw Error("provider failed");
      return { destination };
    },
    async deleteFile(options) {
      calls.push(["delete", options]);
      if (failDelete) throw Error("cleanup failed");
      staged.delete(options.path);
    },
  };
  return { calls, staged };
}

for (const destination of ["gallery", "file", "cancelled"]) {
  test("native adapter preserves bytes and returns " + destination, async () => {
    const { calls, staged } = fixture({ destination });
    assert.equal(await saveStarlightPngOnAndroid(png, filename), destination);
    assert.deepEqual(calls.map(([name]) => name), ["write", "save", "delete"]);
    const cacheName = calls[0][1].path;
    assert.match(cacheName, /^starlight-save-[a-f0-9]{32}\.png$/);
    assert.deepEqual(calls[1][1], { filename, cacheName });
    assert.deepEqual(calls[2][1], { directory: "CACHE", path: cacheName });
    assert.equal(staged.size, 0);
  });
}
test("native write failure cannot reach gallery or report success; cleanup still runs", async () => {
  const { calls } = fixture({ failWrite: true });
  await assert.rejects(saveStarlightPngOnAndroid(png, filename), /저장하지 못했어요/);
  assert.deepEqual(calls.map(([name]) => name), ["write", "delete"]);
});
for (const scenario of [{ failSave: true }, { destination: null }, { destination: "unknown" }]) {
  test("save failure or unexpected result is not reported as saved: " + JSON.stringify(scenario), async () => {
    const { calls, staged } = fixture(scenario);
    await assert.rejects(saveStarlightPngOnAndroid(png, filename), /저장하지 못했어요/);
    assert.deepEqual(calls.map(([name]) => name), ["write", "save", "delete"]);
    assert.equal(staged.size, 0);
  });
}
test("post-save cache cleanup failure does not undo a confirmed save", async () => {
  fixture({ failDelete: true });
  assert.equal(await saveStarlightPngOnAndroid(png, filename), "gallery");
});
test("invalid MIME, empty image, oversized image, and path traversal never call native storage", async () => {
  const { calls } = fixture();
  await assert.rejects(saveStarlightPngOnAndroid(new Blob(["x"], {type:"text/plain"}), filename));
  await assert.rejects(saveStarlightPngOnAndroid(new Blob([], {type:"image/png"}), filename));
  await assert.rejects(saveStarlightPngOnAndroid(new Blob([new Uint8Array(8*1024*1024+1)], {type:"image/png"}), filename));
  await assert.rejects(saveStarlightPngOnAndroid(png, "../other.png"));
  assert.equal(calls.length, 0);
});
test("repeated saves use distinct cache names and never overwrite the share cache", async () => {
  const { calls } = fixture();
  await saveStarlightPngOnAndroid(png, filename);
  await saveStarlightPngOnAndroid(png, filename);
  assert.notEqual(calls[0][1].path, calls[3][1].path);
  assert.notEqual(calls[0][1].path, filename);
});
test("month card accepts only a four-digit year and a valid two-digit month", async () => {
  const { calls } = fixture();
  for (const month of ["2026-13","2026-00","2026-1","../2026-01"]) {
    await assert.rejects(saveStarlightPngOnAndroid(png, "byeolharu-month-"+month+".png"));
  }
  assert.equal(calls.length, 0);
  assert.equal(await saveStarlightPngOnAndroid(png,"byeolharu-month-2026-12.png"),"gallery");
});
test("annual PNG keeps the exact year-only filename contract", async () => {
  const { calls } = fixture();
  for (const year of ["26", "20261", "../2026", "2026-12"]) {
    await assert.rejects(saveStarlightPngOnAndroid(png, "byeolharu-year-" + year + ".png"));
  }
  assert.equal(calls.length, 0);
  assert.equal(await saveStarlightPngOnAndroid(png, "byeolharu-year-2026.png"), "gallery");
});
