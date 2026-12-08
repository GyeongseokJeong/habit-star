import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { catalog, collectionPaths, publicArtworkMasters, runtimeArtworkPaths, validateCollectionCatalog, verifyCollectionAssets } from "./collection-catalog.mjs";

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
    verifyCollectionAssets(root, expanded);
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
