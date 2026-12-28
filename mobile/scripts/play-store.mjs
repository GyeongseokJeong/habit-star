import assert from "node:assert/strict";
import { createPublicKey } from "node:crypto";
import { readFileSync } from "node:fs";
import { ANDROID_APPLICATION_IDS } from "./android-release-version.mjs";

const catalog = JSON.parse(readFileSync(new URL("../play-products.json", import.meta.url), "utf8"));
assert.deepEqual(Object.keys(catalog).sort(), ["aurora", "meteor", "petals", "rain"]);
assert.equal(new Set(Object.values(catalog)).size, 4);
for (const id of Object.values(catalog)) assert.match(id, /^[a-z][a-z0-9_.]{0,54}$/);

// Only the public licensing key from Play Console belongs in this client.
// A normal build, even one with a repository variable available, never starts sales.
export function playStoreConfig(pkg, env = process.env) {
  const mode = env.BYEOLHARU_STORE_MODE || "off";
  assert.ok(["off", "restore", "internal"].includes(mode), "Unknown Play billing mode");
  if (mode === "off") return { mode, key: "" };
  assert.equal(pkg, ANDROID_APPLICATION_IDS.release, "Play billing requires the production package");
  assert.equal(env.BYEOLHARU_ANDROID_RELEASE, "1");
  assert.notEqual(env.BYEOLHARU_ANDROID_QA, "1");
  assert.match(env.BYEOLHARU_PLAY_SEQUENCE ?? "", /^[1-9][0-9]*$/, "Use the manual Play build");
  const key = (env.BYEOLHARU_EFFECTS_PLAY_PUBLIC_KEY || "").trim();
  const bytes = Buffer.from(key, "base64");
  let valid = false;
  try {
    const pub = createPublicKey({ key: bytes, type: "spki", format: "der" });
    valid =
      pub.asymmetricKeyType === "rsa" &&
      pub.asymmetricKeyDetails.modulusLength >= 2048 &&
      pub.export({ type: "spki", format: "der" }).toString("base64") === key;
  } catch {
    /* Never echo input on failure. */
  }
  assert.ok(valid, "Set BYEOLHARU_EFFECTS_PLAY_PUBLIC_KEY to the Play licensing RSA public key");
  return { mode, key };
}

export function renderPlayPlugin(source, pkg, env = process.env) {
  const { mode, key } = playStoreConfig(pkg, env);
  const products = Object.entries(catalog)
    .map(([id, sku]) => `products.put("${id}", "${sku}");`)
    .join("\n        ");
  return source
    .replaceAll("__PACKAGE__", pkg)
    .replace("__STORE_PRODUCTS__", products)
    .replace("__STORE_MODE__", mode)
    .replace("__EFFECTS_PUBLIC_KEY__", key);
}
