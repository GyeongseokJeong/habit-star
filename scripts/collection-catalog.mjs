/** Shared web / Android artwork publication contract. No runtime discovery of unapproved images. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
export const catalog = JSON.parse(readFileSync(join(root, "lib/constellation/collection-assets.json"), "utf8"));
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const stageName = n => "stage-" + String(n).padStart(2, "0");

function imageSize(bytes, format) {
  if (format === "png") {
    assert.ok(bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
      && bytes.toString("ascii", 12, 16) === "IHDR", "Invalid PNG");
    return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  }
  assert.ok(bytes.length >= 30 && bytes.toString("ascii", 0, 4) === "RIFF"
    && bytes.toString("ascii", 8, 12) === "WEBP" && bytes.readUInt32LE(4) + 8 === bytes.length, "Invalid WebP");
  // WebP dimension encodings: extended, lossless, and lossy.
  const chunk = bytes.toString("ascii", 12, 16);
  if (chunk === "VP8X") return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
  if (chunk === "VP8L") {
    assert.equal(bytes[20], 0x2f, "Invalid lossless WebP");
    const bits = bytes.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  assert.equal(chunk, "VP8 ", "Unknown WebP image header");
  assert.ok(bytes.subarray(23, 26).equals(Buffer.from("9d012a", "hex")), "Invalid lossy WebP");
  return [bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff];
}

export function collectionPaths(id, stage) {
  const name = stageName(stage);
  return id === "deer" ? {
    portrait: `assets/constellation/${name}.webp`,
    home: `assets/home-constellation/${name}.webp`,
    original: `public/assets/constellation/originals/${name}.png`,
  } : {
    portrait: `assets/constellation-collections/${id}/portraits/${name}.webp`,
    home: `assets/constellation-collections/${id}/home/${name}.webp`,
    original: `design/collections/${id}/originals/${name}.png`,
    homeOriginal: `design/collections/${id}/home-sources/${name}.png`,
  };
}

export function validateCollectionCatalog(value) {
  assert.ok(Array.isArray(value.collections) && value.collections.length > 0, "Empty collection catalog");
  const ids = new Set();
  for (const entry of value.collections) {
    assert.ok(typeof entry.id === "string" && /^[a-z][a-z0-9-]{0,63}$/.test(entry.id) && !ids.has(entry.id), "Invalid or duplicate collection ID");
    assert.ok(typeof entry.label === "string" && entry.label.trim(), "Missing collection label");
    assert.equal(entry.approved, true, "Collection is not approved");
    assert.ok(typeof entry.approval === "string" && entry.approval.trim(), "Missing artwork approval reference");
    ids.add(entry.id);
    assert.deepEqual(entry.stages.map(row => row.stage), [1, 2, 3, 4, 5, 6], "Exactly six ordered stages required");
    for (const row of entry.stages) {
      const paths = collectionPaths(entry.id, row.stage);
      for (const type of ["portrait", "home", "original"]) {
        const asset = row[type];
        assert.equal(asset.path, paths[type], "Unexpected artwork path");
        assert.match(asset.sha256, /^[0-9a-f]{64}$/, "Missing artwork checksum");
        assert.deepEqual([asset.width, asset.height], type === "home" ? [1950, 850] : [1024, 1536], "Incorrect artwork dimensions");
      }
      if (entry.id !== "deer") {
        const source = row.homeOriginal;
        assert.ok(source, "Missing archived home source");
        assert.equal(source.path, paths.homeOriginal, "Unexpected home source path");
        assert.match(source.sha256, /^[0-9a-f]{64}$/, "Missing home source checksum");
        assert.ok(Number.isInteger(source.width) && Number.isInteger(source.height)
          && source.width > 0 && source.height > 0 && Math.abs(source.width / source.height - 1950 / 850) < 0.02,
          "Incorrect source home aspect ratio");
      }
    }
  }
  assert.ok(ids.has("deer"), "Missing classic collection");
  return value.collections;
}

// The build and app read the same explicit release list. Never infer release
// from presence on disk. An optional server export contains claimable IDs only.
export const releases = JSON.parse(readFileSync(join(root, "lib/constellation/collection-releases.json"), "utf8"));
export function checkCollectionReleases(value, policy, serverIds) {
  const approved = new Set(validateCollectionCatalog(value).map(c => c.id));
  assert.deepEqual(policy.free, ["deer", "whale", "worldtree"], "Free collection policy changed");
  assert.ok(Array.isArray(policy.earned), "Expected earned release list");
  const ids = [...policy.free, ...policy.earned];
  assert.equal(new Set(ids).size, ids.length, "Duplicate or free release ID");
  for (const id of ids) assert.ok(approved.has(id), "Release missing approved assets: " + id);
  if (serverIds !== undefined) {
    assert.ok(Array.isArray(serverIds), "Expected server claimable ID array");
    assert.deepEqual([...serverIds].sort(), [...policy.earned].sort(), "Server and app releases differ");
  }
}

checkCollectionReleases(catalog, releases);

export function runtimeArtworkPaths(value = catalog) {
  return validateCollectionCatalog(value).flatMap(entry =>
    entry.stages.flatMap(row => [row.portrait.path, row.home.path]));
}

export function publicArtworkMasters(value = catalog) {
  return validateCollectionCatalog(value).flatMap(entry =>
    entry.stages.map(row => row.original.path).filter(path => path.startsWith("public/")).map(path => path.slice(7)));
}

// The approval map is kept separately from generated runtime metadata so a
// mistaken Stage/path assignment cannot pass just by recomputing catalog hashes.
function verifyApprovedSourceMap(repositoryRoot, entry, runtimeBytes) {
  const path = `design/collections/${entry.id}/source-map.json`;
  const map = JSON.parse(readFileSync(join(repositoryRoot, path), "utf8"));
  assert.ok(typeof map.status === "string" && /^APPROVED(?:\s|$)/.test(map.status),
    "Missing approved source-map status: " + path);
  assert.ok(Array.isArray(map.sources), "Missing source-map stages: " + path);
  assert.deepEqual(map.sources.map(row => row.stage), [1, 2, 3, 4, 5, 6],
    "Exactly six ordered source-map stages required: " + path);
  for (const row of entry.stages) {
    const source = map.sources[row.stage - 1];
    for (const [type, asset] of [["portrait", row.original], ["home", row.homeOriginal]]) {
      const item = source[type];
      const context = `${entry.id}/stage-${row.stage}/${type}`;
      assert.ok(typeof item?.name === "string" && item.name.trim(), "Missing source name: " + context);
      assert.equal(item.sourceSha256, asset.sha256, "Approved source-map checksum mismatch: " + context);
      assert.equal(item.runtimeSha256, row[type].sha256, "Source-map runtime checksum mismatch: " + context);
    }
  }
  assert.equal(map.runtimeBytes, runtimeBytes, "Source-map runtime byte count mismatch: " + path);
}

export function verifyCollectionAssets(repositoryRoot = root, value = catalog) {
  const entries = validateCollectionCatalog(value);
  // A new gallery release must retain the exact art referenced by v1 recaps.
  if (value === catalog) {
    const pinned = JSON.parse(readFileSync(join(root,"lib/constellation/recap-art-v1.json"),"utf8"));
    for (const c of pinned.collections) for (const {home} of c.stages) {
      assert.equal(digest(readFileSync(join(repositoryRoot,"public",home.path))),home.sha256,
        "Keep the original sealed recap artwork: " + home.path);
    }
  }
  for (const entry of entries) {
    let runtimeBytes = 0;
    for (const row of entry.stages) {
      for (const type of ["portrait", "home", "original", ...(entry.id !== "deer" ? ["homeOriginal"] : [])]) {
        const asset = row[type];
        const archival = type === "original" || type === "homeOriginal";
        const bytes = readFileSync(join(repositoryRoot, archival ? asset.path : "public/" + asset.path));
        assert.equal(digest(bytes), asset.sha256, "Artwork checksum mismatch: " + asset.path);
        assert.deepEqual(imageSize(bytes, archival ? "png" : "webp"), [asset.width, asset.height],
          "Artwork dimension mismatch: " + asset.path);
        if (!archival) runtimeBytes += bytes.length;
      }
    }
    if (entry.id !== "deer") verifyApprovedSourceMap(repositoryRoot, entry, runtimeBytes);
    console.log(`PASS collection ${entry.id}: ${entry.id === "deer" ? 6 : 12} archived PNGs, 12 runtime WebPs, ${runtimeBytes} bytes`);
    if (entry.id !== "deer" && runtimeBytes > 2_500_000) {
      // Size target is an art review decision, not automatic destructive re-encoding.
      assert.ok(typeof entry.sizeException === "string" && entry.sizeException.trim(),
        "Collection exceeds 2.5 MB without reviewed exception: " + entry.id);
    }
  }
  // Unregistered draft/WebP/PNG files cannot accidentally be published with a collection.
  const directory = join(repositoryRoot, "public/assets/constellation-collections");
  if (existsSync(directory)) {
    const expected = runtimeArtworkPaths(value).filter(path => path.startsWith("assets/constellation-collections/")).sort();
    const actual = readdirSync(directory, { recursive: true, withFileTypes: true })
      .filter(item => !item.isDirectory())
      .map(item => resolve(item.parentPath, item.name).slice(join(repositoryRoot, "public").length + 1)).sort();
    assert.deepEqual(actual, expected, "Unregistered collection assets in public");
  }
}
