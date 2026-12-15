import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { checkCollectionReleases, releases, catalog, collectionPaths, publicArtworkMasters, runtimeArtworkPaths, validateCollectionCatalog, verifyCollectionAssets } from "./collection-catalog.mjs";

const repo = resolve(import.meta.dirname, "..");
const classic = catalog.collections[0];
// Synthetic header fixture for the new archived home sources; no release artwork.
const homeSource = Buffer.alloc(24);
Buffer.from("89504e470d0a1a0a", "hex").copy(homeSource);
homeSource.write("IHDR", 12);
homeSource.writeUInt32BE(1950, 16);
homeSource.writeUInt32BE(850, 20);
const another = {
  ...classic, id: "fixture", label: "Synthetic fixture", approval: "test only",
  stages: classic.stages.map(row => {
    const paths = collectionPaths("fixture", row.stage);
    return { stage: row.stage, homeOriginal: { path: paths.homeOriginal, sha256: createHash("sha256").update(homeSource).digest("hex"), width: 1950, height: 850 }, ...Object.fromEntries(["portrait", "home", "original"].map(type =>
      [type, { ...row[type], path: paths[type] }])) };
  }),
};
const expanded = { collections: [classic, another] };

test("catalog automatically includes every approved collection in the Android contract", () => {
  assert.equal(runtimeArtworkPaths(expanded).length, 24);
  assert.equal(publicArtworkMasters(expanded).length, 6);
  assert.ok(runtimeArtworkPaths(expanded).includes("assets/constellation-collections/fixture/home/stage-06.webp"));
  assert.ok(!runtimeArtworkPaths(expanded).some(p => p.endsWith(".png")));
  assert.throws(() => validateCollectionCatalog({ collections: [classic, classic] }), /duplicate/);
  assert.throws(() => validateCollectionCatalog({ collections: [another] }), /Missing classic/);
  assert.throws(() => validateCollectionCatalog({ collections: [classic, { ...another, approval: "" }] }), /approval/);
  assert.throws(() => validateCollectionCatalog({ collections: [classic, { ...another, approved: false }] }), /not approved/);
  assert.throws(() => validateCollectionCatalog({ collections: [classic, { ...another, stages: another.stages.slice(1) }] }), /six/);
  const corrupt = structuredClone(expanded);
  corrupt.collections[1].stages[0].portrait.path = "../unapproved.webp";
  assert.throws(() => validateCollectionCatalog(corrupt), /path/);
});

test("source gate checks hashes, dimensions, archives and prevents unregistered public drafts", () => {
  const root = mkdtempSync(join(tmpdir(), "collection-catalog-"));
  try {
    for (const entry of expanded.collections) {
      for (const row of entry.stages) {
        if (row.homeOriginal) {
          const archive = join(root, row.homeOriginal.path);
          mkdirSync(dirname(archive), { recursive: true });
          writeFileSync(archive, homeSource);
        }
        for (const type of ["portrait", "home", "original"]) {
          const prefix = type === "original" ? "" : "public/";
          const dest = join(root, prefix + row[type].path);
          mkdirSync(dirname(dest), { recursive: true });
          copyFileSync(join(repo, prefix + classic.stages[row.stage - 1][type].path), dest);
        }
      }
    }
    const sourceMapPath = join(root, "design/collections/fixture/source-map.json");
    const sourceMap = {
      status: "APPROVED — synthetic test fixture only",
      sources: another.stages.map(row => ({
        stage: row.stage,
        portrait: { name: `portrait-${row.stage}.png`, sourceSha256: row.original.sha256, runtimeSha256: row.portrait.sha256 },
        home: { name: `home-${row.stage}.png`, sourceSha256: row.homeOriginal.sha256, runtimeSha256: row.home.sha256 },
      })),
      runtimeBytes: another.stages.reduce((sum, row) => sum + statSync(join(root, "public", row.portrait.path)).size
        + statSync(join(root, "public", row.home.path)).size, 0),
    };
    const writeSourceMap = (map) => writeFileSync(sourceMapPath, JSON.stringify(map));
    assert.throws(() => verifyCollectionAssets(root, expanded), /source-map\.json/);
    writeSourceMap(sourceMap);
    verifyCollectionAssets(root, expanded);
    writeSourceMap({ ...sourceMap, status: "DRAFT" });
    assert.throws(() => verifyCollectionAssets(root, expanded), /Missing approved source-map status/);
    writeSourceMap({ ...sourceMap, sources: [...sourceMap.sources].reverse() });
    assert.throws(() => verifyCollectionAssets(root, expanded), /ordered source-map stages/);
    const swapped = structuredClone(sourceMap);
    [swapped.sources[3].portrait, swapped.sources[4].portrait] = [swapped.sources[4].portrait, swapped.sources[3].portrait];
    writeSourceMap(swapped);
    assert.throws(() => verifyCollectionAssets(root, expanded), /Approved source-map checksum mismatch: fixture\/stage-4\/portrait/);
    const swappedRuntime = structuredClone(sourceMap);
    [swappedRuntime.sources[3].home.runtimeSha256, swappedRuntime.sources[4].home.runtimeSha256] =
      [swappedRuntime.sources[4].home.runtimeSha256, swappedRuntime.sources[3].home.runtimeSha256];
    writeSourceMap(swappedRuntime);
    assert.throws(() => verifyCollectionAssets(root, expanded), /Source-map runtime checksum mismatch: fixture\/stage-4\/home/);
    writeSourceMap({ ...sourceMap, runtimeBytes: sourceMap.runtimeBytes + 1 });
    assert.throws(() => verifyCollectionAssets(root, expanded), /runtime byte count mismatch/);
    writeSourceMap(sourceMap);
    // Simulate an accidental Stage 4/5 runtime swap followed by regeneration of
    // both catalog hashes: byte integrity alone would accept it, approval map must not.
    const rehashed = structuredClone(expanded);
    const rows = rehashed.collections[1].stages;
    const home4 = join(root, "public", rows[3].home.path);
    const home5 = join(root, "public", rows[4].home.path);
    const classicHome4 = join(repo, "public", classic.stages[3].home.path);
    const classicHome5 = join(repo, "public", classic.stages[4].home.path);
    copyFileSync(classicHome5, home4);
    copyFileSync(classicHome4, home5);
    [rows[3].home.sha256, rows[4].home.sha256] = [rows[4].home.sha256, rows[3].home.sha256];
    assert.throws(() => verifyCollectionAssets(root, rehashed), /Source-map runtime checksum mismatch: fixture\/stage-4\/home/);
    copyFileSync(classicHome4, home4);
    copyFileSync(classicHome5, home5);
    const file = join(root, "public", another.stages[3].home.path);
    writeFileSync(file, "altered bytes");
    assert.throws(() => verifyCollectionAssets(root, expanded), /checksum mismatch/);
    copyFileSync(join(repo, "public", classic.stages[3].home.path), file);
    const unregistered = join(root, "public/assets/constellation-collections/unapproved.webp");
    writeFileSync(unregistered, "draft");
    assert.throws(() => verifyCollectionAssets(root, expanded), /Unregistered/);
    rmSync(unregistered);
    rmSync(join(root, another.stages[5].original.path));
    assert.throws(() => verifyCollectionAssets(root, expanded), /ENOENT/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("the user-approved whale home stages 4 (A) and 5 (Y) retain their exact source and runtime hashes", () => {
  const whale = catalog.collections.find(entry => entry.id === "whale");
  assert.equal(whale?.approved, true);
  assert.equal(whale.stages[3].homeOriginal.sha256, "2ca7a9deed2ee3b67b1e0843b196dd03f9279b7f713ae579875188c01f0fb2d6");
  assert.equal(whale.stages[3].home.sha256, "40a7f4d148e453e41fc4de0d13e9db4feb1269a78703a61ec845260dc496f159");
  assert.equal(whale.stages[4].homeOriginal.sha256, "b19266e8f793d13a0e76cabf049983da3a1fbcc460ed6248e61321fb7e867113");
  assert.equal(whale.stages[4].home.sha256, "3a55459cdf18a1bac9c6a9f4c012ca6bb5340196326e6bb1445e6500a1f78d06");
  verifyCollectionAssets(repo, catalog);
});

test("all twelve exact user-approved worldtree V2 originals stay in stage order", () => {
  // Independently pinned from the approved V2 source package (not generated catalog data).
  const approvedPairs = [
    ["120a47e8a2bb13aa57603fdc18941fd53f38e9eca237acef89888a986cf04a9a", "363ccadbaf23322d1bcac818ea98484e246b0aa6b17b2b20e3545eeb2153833f"],
    ["e086ba6aa7da945524f96eb72bc5917c1485b63ba1eb7906b2bbc82d08e73cc8", "997bd3877fc1f26de783b21a1d39e594d093b902c1dfa8367c9bb04c31e81a9b"],
    ["f469be4b9a949c57d8c7e5fabfe96e2dcbb7ba4eb721ebcaf33c3d52ef5ce4fa", "21f01ec942753503d8626ebdb9b7e0d95daac453cc2352d1e8a9a1b6e1e31491"],
    ["e27d0410bca370501c1e3bfd4a907f650028aa5b1a659f5f050d2ee525428cb3", "cadf7957d6cbee2ce13d51d5ecc78610bcf295830f1b83fd61697a4991d5e55e"],
    ["a49381e5b9efccff164ca014a8bcd60130242cf0a283dfa6d89f89ddc70373c9", "689d3c8d2cafef2ead41cc28702589642750fac3afd70176142aa0557af6ed62"],
    ["c0ba42cd100e6e6e3656c3767fd7438a1e26ef4d356c6ba309869836ad750d53", "d54cdc8e08e8e40d29343e8dc1715337e8391cc77ea30725d66854481d3995c8"],
  ];
  const tree = catalog.collections.find(entry => entry.id === "worldtree");
  assert.equal(tree?.approved, true);
  assert.equal(tree.label, "세계수");
  assert.deepEqual(tree.stages.map(row => [row.original.sha256, row.homeOriginal.sha256]), approvedPairs);
  assert.equal(new Set(tree.stages.flatMap(row => [row.portrait.sha256, row.home.sha256])).size, 12);
  assert.equal(runtimeArtworkPaths().filter(path => path.startsWith("assets/constellation-collections/worldtree/")).length, 12);
  verifyCollectionAssets(repo, catalog);
});

test("approved artwork, permanent free access and earned releases are different contracts", () => {
  const candidate = { collections: [...catalog.collections, another] };
  const ready = { free: releases.free, earned: [another.id] };
  checkCollectionReleases(candidate, { ...ready, earned: [] }, []);
  checkCollectionReleases(candidate, ready, ["fixture"]);
  assert.throws(() => checkCollectionReleases(candidate, ready, []), /differ/);
  assert.throws(() => checkCollectionReleases(candidate, ready, ["fixture","extra"]), /differ/);
  assert.throws(() => checkCollectionReleases(candidate, { ...ready, earned: ["fixture","fixture"] }), /Duplicate/);
  assert.throws(() => checkCollectionReleases(candidate, { ...ready, earned: ["whale"] }), /free/);
  assert.throws(() => checkCollectionReleases(catalog, ready), /missing approved/);
  assert.throws(() => checkCollectionReleases(expanded, ready), /missing approved/);
  for (const id of [null, undefined, "x".repeat(65)])
    assert.throws(() => validateCollectionCatalog({ collections: [classic, { ...another, id }] }), /Invalid or duplicate/);
});
