import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { tmpdir } from "node:os";
import { CONSTELLATION_MASTER_ASSETS, CONSTELLATION_RUNTIME_ASSETS, copyAndroidPublicAssets, verifyStagedConstellationAssets } from "./constellation-assets.mjs";

const root = resolve(import.meta.dirname,"../..");
const read = file => readFileSync(resolve(root,file),"utf8");

test("the packaged Android bundle renders raw stage images without a Next optimizer",()=>{
  const artwork=read("components/constellation-artwork.tsx");
  const packager=read("mobile/scripts/build-packaged-guest.mjs");
  assert.match(artwork,/unoptimized=\{process\.env\.NEXT_PUBLIC_ANDROID_PACKAGED_GUEST === "true"\}/);
  assert.match(packager,/"process\.env\.NEXT_PUBLIC_ANDROID_PACKAGED_GUEST": '"true"'/);
  for(let stage=1;stage<=6;stage++) {
    const s=String(stage).padStart(2,"0");
    assert.ok(existsSync(resolve(root,"public/assets/constellation/stage-"+s+".webp")),"Missing Stage "+stage+" bundled artwork");
  }
  assert.match(packager,/copyAndroidPublicAssets\(resolve\(root, "public"\), out\)/);
});

test("Android stages the actual approved WebP assets unchanged but leaves PNG masters in the source", () => {
  const source = resolve(root, "public");
  const out = mkdtempSync(resolve(tmpdir(), "byeolharu-art-"));
  try {
    copyAndroidPublicAssets(source, out);
    verifyStagedConstellationAssets(source, out);
    for (const file of CONSTELLATION_MASTER_ASSETS) assert.ok(existsSync(resolve(source, file)), file);
    for (const file of ["icon-192.png", "icon-512.png", "starlit-night.png", "noto-color-emoji-colr.woff2"]) {
      assert.deepEqual(readFileSync(resolve(out, file)), readFileSync(resolve(source, file)));
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("the filter excludes only the six exact masters and the staging verifier rejects regressions", () => {
  const temp = mkdtempSync(resolve(tmpdir(), "byeolharu-art-fixture-"));
  const source = resolve(temp, "public"), out = resolve(temp, "staged");
  const otherAssets = ["icon-512.png", "assets/constellation/stage-01.png", "assets/constellation/originals/README.md", "assets/other/originals/stage-01.png"];
  try {
    for (const file of [...CONSTELLATION_MASTER_ASSETS, ...CONSTELLATION_RUNTIME_ASSETS, ...otherAssets]) {
      const path = resolve(source, file);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, file);
    }
    copyAndroidPublicAssets(source, out);
    verifyStagedConstellationAssets(source, out);
    for (const file of otherAssets) assert.equal(readFileSync(resolve(out, file), "utf8"), file);
    for (const file of CONSTELLATION_MASTER_ASSETS) {
      const path = resolve(out, file);
      writeFileSync(path, "accidental master");
      assert.throws(() => verifyStagedConstellationAssets(source, out), /Unexpected packaged artwork master/);
      rmSync(path);
    }
    for (const file of CONSTELLATION_RUNTIME_ASSETS) {
      const path = resolve(out, file);
      writeFileSync(path, "corrupted");
      assert.throws(() => verifyStagedConstellationAssets(source, out), /altered staged artwork/);
      rmSync(path);
      assert.throws(() => verifyStagedConstellationAssets(source, out), /ENOENT/);
      writeFileSync(path, file);
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("Android share uses Capacitor's FileProvider and native share sheet, not browser share",()=>{
  const main=read("mobile/packaged-guest/main.tsx");
  const app=read("components/byeolharu.tsx");
  const growth=read("components/constellation-growth-view.tsx");
  const preview=read("components/starlight-card-preview.tsx");
  const adapter=read("mobile/packaged-guest/native-starlight-share.ts");
  const pkg=JSON.parse(read("mobile/package.json"));
  assert.ok(pkg.dependencies["@capacitor/filesystem"] && pkg.dependencies["@capacitor/share"]);
  assert.match(main,/nativeShare=\{isAndroid \? shareStarlightPngOnAndroid : undefined\}/);
  assert.match(app,/nativeShare=\{nativeShare\}/);
  assert.match(growth,/nativeShare=\{nativeShare\}/);
  assert.match(preview,/if \(nativeShare\)/);
  assert.match(preview,/\.then\(\(png\) => nativeShare\(png, starlightPngFilename\(stage\.stage\)\)\)/);
  assert.match(adapter,/Directory\.Cache/);
  assert.match(adapter,/Filesystem\.writeFile/);
  assert.match(adapter,/Filesystem\.getUri/);
  assert.match(adapter,/Share\.share/);
  assert.doesNotMatch(adapter,/serviceRole|SUPABASE|fetch\(/);
});

test("Android saves through the registered native plugin, not WebView blob downloads", () => {
  const main=read("mobile/packaged-guest/main.tsx");
  const app=read("components/byeolharu.tsx");
  const growth=read("components/constellation-growth-view.tsx");
  const preview=read("components/starlight-card-preview.tsx");
  const patcher=read("mobile/scripts/patch-android.mjs");
  const plugin=read("mobile/native/ByeolharuStarlightSavePlugin.java.template");
  assert.match(main,/nativeSave=\{isAndroid \? saveStarlightPngOnAndroid : undefined\}/);
  for (const source of [app,growth]) assert.match(source,/nativeSave=\{nativeSave\}/);
  assert.match(preview,/if \(nativeSave\) \{[\s\S]*?await nativeSave\(png, filename\)[\s\S]*?result !== "cancelled"[\s\S]*?else \{\s*downloadStarlightPng\(png, filename\)/);
  assert.match(patcher,/registerPlugin\(ByeolharuStarlightSavePlugin\.class\)/);
  assert.match(patcher,/ByeolharuStarlightSavePlugin\.java\.template/);
  assert.match(plugin,/@CapacitorPlugin\(name = "ByeolharuStarlightSave"\)/);
  assert.match(plugin,/Build\.VERSION\.SDK_INT >= Build\.VERSION_CODES\.Q/);
  assert.match(plugin,/MediaStore\.Images\.Media\.RELATIVE_PATH, Environment\.DIRECTORY_PICTURES \+ "\/별하루"/);
  assert.match(plugin,/IS_PENDING, 1[\s\S]*?resolver\.insert[\s\S]*?copyImage\(source, resolver, uri\)[\s\S]*?IS_PENDING, 0[\s\S]*?resolver\.update[\s\S]*?published = true/);
  assert.match(plugin,/if \(!published\)[\s\S]*?resolver\.delete\(uri/);
  assert.match(plugin,/Intent.ACTION_CREATE_DOCUMENT/);
  assert.match(plugin,/Activity.RESULT_CANCELED[\s\S]*?resolve\(call, "cancelled"\)/);
  assert.match(plugin,/getCanonicalFile\(\)/);
  assert.match(plugin,/in\.readInt\(\) != 1080 \|\| in\.readInt\(\) != 1350/);
  assert.doesNotMatch(plugin,/READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|READ_MEDIA_IMAGES|MANAGE_EXTERNAL_STORAGE|https?:\/\//);
});
