import assert from "node:assert/strict";
import { QA_PACKAGE } from "./android-release-version.mjs";
import { playStoreConfig } from "./play-store.mjs";
import { sourceBuildInfo } from "./build-info.mjs";
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { verifyCollectionAssets } from "../../scripts/collection-catalog.mjs";
import { copyAndroidPublicAssets, verifyStagedConstellationAssets } from "./constellation-assets.mjs";

assert.equal(process.env.BYEOLHARU_POC_PACKAGED_GUEST, "1", "STEP 9 packaging must be explicitly enabled");
assert.notEqual(process.env.BYEOLHARU_POC_REMOTE_DEBUG, "1", "Packaged Android may not use remote WebView");
assert.notEqual(process.env.BYEOLHARU_POC_NOTIFICATIONS, "1", "STEP 9 is separate from notification demo packages");
const mobile = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const root = resolve(mobile, "..");
// Keep the simulated store outside the directory Capacitor copies into the APK.
const preview = process.argv.includes("--store-preview");
const out = resolve(mobile, preview ? "dist/store-preview" : "www-packaged-guest");
const provenance = sourceBuildInfo(root, true);
const billing = playStoreConfig(provenance.applicationId);
const testBuild = provenance.variant === "debug" || provenance.applicationId === QA_PACKAGE;
if (preview) assert.equal(provenance.variant, "debug", "Store fixture requires Debug");
const withStore = preview || billing.mode !== "off";
const widgetDirectPractice = ["debug", "release-enabled"].includes(provenance.widgetPractice);
// Public API settings only. Never package secret/service-role credentials.
const publicAuth = JSON.parse(readFileSync(resolve(mobile, "public-auth-config.json"), "utf8"));
assert.match(publicAuth.supabaseUrl, /^https:\/\/[a-z0-9-]+\.supabase\.co$/);
assert.match(publicAuth.supabasePublishableKey, /^sb_publishable_[A-Za-z0-9_-]+$/);
assert.match(publicAuth.siteOrigin, /^https:\/\/[a-z0-9.-]+$/);
assert.ok(!publicAuth.siteOrigin.includes("localhost"));
rmSync(out, {recursive:true,force:true});
mkdirSync(out, {recursive:true});
// First-party runtime resources (artwork, PWA icons, emoji, etc.), not the
// archival PNG masters; cards display/share the approved WebP derivatives.
verifyCollectionAssets(root);
copyAndroidPublicAssets(resolve(root, "public"), out);
verifyStagedConstellationAssets(resolve(root, "public"), out);
copyFileSync(resolve(mobile, "packaged-guest/index.html"), resolve(out, "index.html"));
copyFileSync(resolve(mobile, "packaged-guest/safe-area.css"), resolve(out, "safe-area.css"));
writeFileSync(resolve(out, "build-info.json"), JSON.stringify(provenance, null, 2) + "\n");

// Browser-only React code. Disable server-auth client initialization for the
// first guest-only Android APK. No credentials are embedded in the package.
await build({
  absWorkingDir: root,
  entryPoints: [resolve(mobile, "packaged-guest/main.tsx")],
  outfile: resolve(out, "app.js"),
  tsconfig: resolve(root, "tsconfig.json"),
  platform: "browser",
  format: "iife",
  bundle: true,
  // These modules only export React UI/hooks. Avoid retaining their catalogue
  // initializers (Object.keys etc.) after eliminating the last free-build call.
  plugins: withStore ? [] : [{
    name: "omit-store",
    setup(builder) {
      builder.onResolve({ filter: /^\.\/(insights|qa-insights|play-effects)$/ }, args => ({
        path: resolve(args.resolveDir, args.path + ".tsx"), sideEffects: false,
      }));
    },
  }],
  // Browser-only compatibility for third-party modules using Node process.
  inject: [resolve(mobile, "packaged-guest/browser-process-shim.js")],
  minify: true,
  target: "es2022",
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_APP_VERSION": JSON.stringify(provenance.version),
    "process.env.NEXT_PUBLIC_BUILD_SHA": JSON.stringify(provenance.sourceSha),
    "process.env.NEXT_PUBLIC_ANDROID_STORE": JSON.stringify(preview ? "preview" : billing.mode),
    "process.env.NEXT_PUBLIC_EFFECTS_PLAY": JSON.stringify(billing.mode === "off" ? "false" : "true"),
    "process.env.NEXT_PUBLIC_ANDROID_TEST_BUILD": JSON.stringify(testBuild ? "true" : "false"),
    "process.env.NEXT_PUBLIC_ANDROID_RELEASE": JSON.stringify(provenance.variant === "release" ? "true" : "false"),
    "process.env.NEXT_PUBLIC_ANDROID_WIDGET_DIRECT_PRACTICE": JSON.stringify(widgetDirectPractice ? "true" : "false"),
    "process.env.NEXT_PUBLIC_ANDROID_PACKAGED_GUEST": '"true"',
    "process.env.NEXT_PUBLIC_CLOUD_ENABLED": '"true"',
    "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify(publicAuth.supabaseUrl),
    "process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(publicAuth.supabasePublishableKey),
    "process.env.NEXT_PUBLIC_SITE_URL": JSON.stringify(publicAuth.siteOrigin),
  },
  loader: {
    ".svg": "file", ".png": "file", ".jpeg": "file", ".jpg": "file",
    ".webp": "file", ".woff": "file", ".woff2": "file",
  },
  logLevel:"info",
});
// Isolated offline runtime: Debug and normal Release.
// No React mount, network or Auth client.
if (widgetDirectPractice) {
  await build({
    absWorkingDir: root,
    entryPoints: [resolve(mobile, "packaged-guest/widget-cold-entry.ts")],
    outfile: resolve(out, "widget-cold-runtime.js"),
    tsconfig: resolve(root, "tsconfig.json"),
    platform: "browser", format: "iife", bundle: true, minify: true, target: "es2022",
  });
}
// Detached offline maintenance shares the existing repository and planner.
await build({
  absWorkingDir: root,
  entryPoints: [resolve(mobile, "packaged-guest/offline-maintenance-entry.ts")],
  outfile: resolve(out, "offline-maintenance-runtime.js"),
  tsconfig: resolve(root, "tsconfig.json"),
  platform: "browser", format: "iife", bundle: true, minify: true, target: "es2022",
});
// Debug and standard Release get this runtime; rollback excludes it.
if (provenance.backgroundBackup !== "disabled") {
  await build({
    absWorkingDir: root,
    entryPoints: [resolve(mobile, "packaged-guest/background-backup-entry.ts")],
    outfile: resolve(out, "background-backup-runtime.js"),
    tsconfig: resolve(root, "tsconfig.json"),
    platform: "browser", format: "iife", bundle: true, minify: true, target: "es2022",
    inject: [resolve(mobile, "packaged-guest/browser-process-shim.js")],
    define: {
      "process.env.NODE_ENV": '"production"',
      "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify(publicAuth.supabaseUrl),
      "process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(publicAuth.supabasePublishableKey),
    },
  });
}
// Reuse the actual design CSS, not an invented look-alike.
const cssPath = resolve(root, "app/globals.css");
const css = readFileSync(cssPath, "utf8");
const result = await postcss([tailwind({base:root})]).process(
  withStore ? css : css.replace('@import "../components/insights.css";', ""),
  {from:cssPath,to:resolve(out,"app.css")},
);
writeFileSync(resolve(out,"app.css"), result.css);
const js = readFileSync(resolve(out,"app.js"),"utf8");
for (const marker of ["stage-trial-v1", "qa-plan-switch-v1", "effect-trial-v1"]) {
  assert.equal(js.includes(marker), preview, "Test controls must stay in the isolated fixture: " + marker);
}
for (const name of ["ByeolharuPlus", "ByeolharuEffects"]) {
  assert.equal(js.includes(name), billing.mode !== "off", name + " requires Play opt-in");
}
if (!withStore) {
  const strings = js.replace(/\\u([0-9a-f]{4})/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  const blocked = /store-root|fx-checkout|fx-spray|insights-worker\.js|home-store|별빛 스토어|상세 분석|별하루 플러스|별빛 소나기|오로라 물결/;
  assert.equal(strings.match(blocked)?.[0], undefined, "Paid feature in the free app");
  assert.doesNotMatch(result.css, /\.store-root|\.fx-checkout/);
}
assert.ok(js.length > 30000,"Actual application bundle appears empty");
assert.ok(!js.includes("service_role"),"Do not embed server credentials");
const html=readFileSync(resolve(out,"index.html"),"utf8");
assert.ok(!/https?:\/\/[^"'\s]+/.test(html),"Packaged shell may not load remote scripts");
console.log("Packaged Byeolharu guest UI: "+js.length+" bytes JS, "+result.css.length+" bytes CSS; source "+provenance.sourceSha.slice(0, 8));

// No auth, storage, habit labels or network in the analysis worker.
if (withStore) await build({
  entryPoints: [resolve(mobile, "packaged-guest/insights-worker.ts")],
  outfile: resolve(out, "insights-worker.js"),
  platform: "browser", format: "iife", target: "es2022", bundle: true, minify: true,
});
