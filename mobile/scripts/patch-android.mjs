/**
 * Patch the generated Capacitor Android project from versioned native templates.
 * Debug and release are generated in separate clean build directories.
 */
import { readFileSync, writeFileSync, readdirSync, rmSync, mkdirSync, copyFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { playStoreConfig, renderPlayPlugin } from "./play-store.mjs";
import { applyLauncherIcons } from "./generate-launcher-icons.mjs";
import { applyLaunchScreen } from "./patch-launch-screen.mjs";
import { androidPackage, isQa, androidVariant, patchGradleVersion, readAndroidVersion } from "./android-release-version.mjs";
import { backgroundBackupMode } from "./background-backup-mode.mjs";
import { patchWidgetPracticeManifest, widgetPracticeMode } from "./widget-practice-mode.mjs";

const mobileRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = resolve(mobileRoot, "android/app/src/main/java");
const template = readFileSync(resolve(mobileRoot, "native/MainActivity.java.template"), "utf8");

function findActivityFiles(folder) {
  const found = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const file = join(folder, entry.name);
    if (entry.isDirectory()) found.push(...findActivityFiles(file));
    else if (entry.isFile() && entry.name === "MainActivity.java") found.push(file);
  }
  return found;
}

const files = findActivityFiles(sourceRoot);
assert.equal(files.length, 1, "Expected exactly one generated MainActivity.java");
const path = files[0];
const current = readFileSync(path, "utf8");
const match = current.match(/^package ([a-zA-Z_][a-zA-Z_0-9]*(?:\.[a-zA-Z_][a-zA-Z_0-9]*)*);/m);
assert.ok(match, "Could not read the generated Android package name");
assert.ok(current.includes("extends BridgeActivity"), "Unexpected activity template; refusing patch");
const targetPackage = match[1];
assert.equal(
  targetPackage,
  androidPackage(androidVariant()),
  "Refusing to patch another Android package",
);
assert.ok(template.includes("__PACKAGE__"), "Missing package placeholder in native template");
// Keep the native allowlist scoped to the compiled package. The Play update plugin
// intentionally retains its production-only guard, even in a QA build.
const qa = isQa(androidVariant());
const withPackageGuard = source => qa
  ? source.replaceAll('"app.byeolharu.android"', JSON.stringify(targetPackage))
  : source;
const withBilling = playStoreConfig(targetPackage).mode !== "off";
const plugins = [
  "registerPlugin(ByeolharuDeviceSettingsPlugin.class);",
  "registerPlugin(ByeolharuAppUpdatePlugin.class);",
  ...(withBilling ? [
    "registerPlugin(ByeolharuPlusPlugin.class);",
    "registerPlugin(ByeolharuEffectsPlugin.class);",
  ] : []),
  "registerPlugin(ByeolharuStarlightSavePlugin.class);",
];
const patched = withPackageGuard(template)
  .replace("__PACKAGE__", targetPackage)
  .replace("__GUEST_SETTINGS_PLUGIN_REGISTER__", plugins.join("\n        "));
assert.ok(!patched.includes("__PACKAGE__"));
assert.ok(!patched.includes("__GUEST_SETTINGS_PLUGIN_REGISTER__"));
if (current !== patched) writeFileSync(path, patched);
const pluginTemplate = readFileSync(
  resolve(mobileRoot, "native/ByeolharuDeviceSettingsPlugin.java.template"),
  "utf8",
);
assert.ok(pluginTemplate.includes("__PACKAGE__"), "Missing notification settings plugin package placeholder");
const pluginPath = join(dirname(path), "ByeolharuDeviceSettingsPlugin.java");
writeFileSync(pluginPath, pluginTemplate.replaceAll("__PACKAGE__", targetPackage));
const updateTemplate = readFileSync(resolve(mobileRoot, "native/ByeolharuAppUpdatePlugin.java.template"), "utf8");
assert.ok(updateTemplate.includes("__PACKAGE__"));
writeFileSync(join(dirname(path), "ByeolharuAppUpdatePlugin.java"), updateTemplate.replaceAll("__PACKAGE__", targetPackage));
if (withBilling) {
  const plusStart = process.env.BYEOLHARU_PLUS_START_MS || "0";
  const publicKey = process.env.BYEOLHARU_PLUS_PLAY_PUBLIC_KEY || "";
  assert.match(plusStart, /^(0|[1-9][0-9]{12})$/);
  assert.match(publicKey, /^[A-Za-z0-9+/=]*$/);
  assert.equal(plusStart === "0", !publicKey, "Configure both Plus settings or neither");
  const plusTemplate = readFileSync(resolve(mobileRoot, "native/ByeolharuPlusPlugin.java.template"), "utf8");
  writeFileSync(join(dirname(path), "ByeolharuPlusPlugin.java"), plusTemplate.replaceAll("__PACKAGE__", targetPackage)
    .replace("__PLUS_START__", plusStart).replace("__PLUS_PUBLIC_KEY__", publicKey));
  const effectsTemplate = readFileSync(resolve(mobileRoot, "native/ByeolharuEffectsPlugin.java.template"), "utf8");
  writeFileSync(join(dirname(path), "ByeolharuEffectsPlugin.java"), renderPlayPlugin(effectsTemplate, targetPackage));
} else {
  // A developer may sync the same generated project after an internal build.
  for (const name of ["ByeolharuPlusPlugin.java", "ByeolharuEffectsPlugin.java"]) {
    rmSync(join(dirname(path), name), { force: true });
  }
}
const starlightTemplate = readFileSync(resolve(mobileRoot, "native/ByeolharuStarlightSavePlugin.java.template"), "utf8");
assert.ok(starlightTemplate.includes("__PACKAGE__"));
writeFileSync(join(dirname(path), "ByeolharuStarlightSavePlugin.java"), starlightTemplate.replaceAll("__PACKAGE__", targetPackage));
console.log(`Android native PoC activity patched for ${targetPackage}`);

// Navigate back to the existing test app after email, without transferring tokens.

const returnManifestPath = resolve(mobileRoot, "android/app/src/main/AndroidManifest.xml");
let returnManifest = readFileSync(returnManifestPath, "utf8");
const initialManifest = returnManifest;
const returnFilter = `            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="byeolharu-return" android:host="auth" android:path="/return" />
            </intent-filter>
`;
const activityPattern = /(<activity\b[^>]*android:name="\.MainActivity"[^>]*>)([\s\S]*?)(<\/activity>)/;
const activity = returnManifest.match(activityPattern);
assert.ok(activity, "Missing MainActivity in generated Android manifest");
assert.ok(activity[1].includes('android:exported="true"'), "Return activity must be exported");
if (!qa && !activity[2].includes('android:scheme="byeolharu-return"')) {
  returnManifest = returnManifest.replace(activityPattern, (_, start, body, end) => start + body + "\n" + returnFilter + end);
}
// User-controlled exact-alarm special access, never the restricted USE_EXACT_ALARM.
if (!returnManifest.includes("android.permission.SCHEDULE_EXACT_ALARM")) {
  const header = returnManifest.match(/<manifest\b[^>]*>/);
  assert.ok(header, "Missing Android manifest root");
  returnManifest = returnManifest.replace(header[0],
    header[0] + '\n    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />');
}
// One discoverable resizable widget; keep both component identities for upgrades.
const widgetNative = resolve(mobileRoot, "native/widgets");
const mainRoot = resolve(mobileRoot, "android/app/src/main");
for (const name of ["ByeolharuWidgetProvider", "ByeolharuWidgetCompletionDisplay", "ByeolharuWidgetPreview", "ByeolharuWidgetConfigActivity", "ByeolharuWidgetListService", "ByeolharuWidgetApplication", "ByeolharuWidgetRuntimeProbe", "ByeolharuWidgetColdPractice", "ByeolharuColdReminder", "ByeolharuColdReminderKey", "ByeolharuWidgetBridgeLease", "ByeolharuOfflineMaintenance", "ByeolharuMaintenanceReminders"]) {
  writeFileSync(join(dirname(path), name + ".java"),
    withPackageGuard(readFileSync(join(widgetNative, name + ".java.template"), "utf8")).replaceAll("__PACKAGE__", targetPackage));
}
// Debug and standard Release use the same bounded job; disabled is the rollback build.
const backgroundMode = backgroundBackupMode(androidVariant());
const cloudOrigin = JSON.parse(readFileSync(resolve(mobileRoot, "public-auth-config.json"), "utf8")).supabaseUrl;
assert.match(cloudOrigin, /^https:\/\/[a-z0-9-]+\.supabase\.co$/);
writeFileSync(join(dirname(path), "ByeolharuBackgroundSync.java"),
  withPackageGuard(readFileSync(join(widgetNative, "ByeolharuBackgroundSync.java.template"), "utf8"))
    .replaceAll("__PACKAGE__", targetPackage).replaceAll("__CLOUD_ORIGIN__", cloudOrigin)
    .replaceAll("__BACKGROUND_RELEASE_ENABLED__", String(backgroundMode === "release-enabled")));
mkdirSync(join(mainRoot, "assets"), { recursive: true });
copyFileSync(join(widgetNative, "widget-runtime-probe.html"), join(mainRoot, "assets", "byeolharu-widget-runtime-probe.html"));
for (const folder of ["layout", "xml", "drawable", "drawable-nodpi"]) {
  const dest = join(mainRoot, "res", folder);
  mkdirSync(dest, { recursive: true });
  for (const file of readdirSync(join(widgetNative, folder))) {
    const source = join(widgetNative, folder, file);
    if (folder === "xml") writeFileSync(join(dest, file), readFileSync(source, "utf8").replaceAll("__PACKAGE__", targetPackage));
    else copyFileSync(source, join(dest, file));
  }
}
copyFileSync(
  join(mobileRoot, "native/drawable/ic_stat_byeolharu.xml"),
  join(mainRoot, "res/drawable/ic_stat_byeolharu.xml"),
);
// Remove retired unmerged prototype registrations if an existing generated tree is reused.
returnManifest = returnManifest.replace(/<receiver\b[^>]*android:name="\.ByeolharuWidgetProvider\$(?:Growth|Practice)"[^>]*>[\s\S]*?<\/receiver>\s*/g, "");
for (const [name, resource, label] of [
  ["Mini", "byeolharu_widget_mini_info", "별하루 · 미니"],
  ["Compact", "byeolharu_widget_compact_info", "별하루 · 습관"],
]) {
  const receiver = ".ByeolharuWidgetProvider$" + name;
  if (!returnManifest.includes(`android:name="${receiver}"`)) {
    assert.ok(returnManifest.includes("</application>"), "Missing Android application");
    returnManifest = returnManifest.replace("</application>", `
        <receiver android:name="${receiver}" android:exported="false" android:label="${label}">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data android:name="android.appwidget.provider" android:resource="@xml/${resource}" />
        </receiver>
    </application>`);
  }
}
// Replace old per-provider date broadcasts on reused generated projects.
returnManifest = returnManifest.replace(/<receiver\b[^>]*android:name="\.ByeolharuWidgetProvider\$(?:Mini|Compact)"[^>]*>[\s\S]*?<\/receiver>/g,
  block => block
    .replace(/\s*<action android:name="android\.intent\.action\.(?:DATE_CHANGED|TIME_SET|TIMEZONE_CHANGED)"\s*\/>/g, "")
    .replace('android:label="별하루 · 간편"', 'android:label="별하루 · 습관"'));
if (!returnManifest.includes('android.permission.RECEIVE_BOOT_COMPLETED')) {
  returnManifest = returnManifest.replace(/<manifest\b[^>]*>/, header => header + '\n    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />');
}
if (!returnManifest.includes('android:name=".ByeolharuOfflineMaintenance"')) {
  returnManifest = returnManifest.replace("</application>", `
    <receiver android:name=".ByeolharuOfflineMaintenance" android:exported="false" android:directBootAware="false">
      <intent-filter>
        <action android:name="android.intent.action.BOOT_COMPLETED" />
        <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
        <action android:name="android.intent.action.DATE_CHANGED" />
        <action android:name="android.intent.action.TIME_SET" />
        <action android:name="android.intent.action.TIMEZONE_CHANGED" />
      </intent-filter>
    </receiver>
    </application>`);
}
if (!returnManifest.includes('android:name=".ByeolharuWidgetConfigActivity"')) {
  returnManifest = returnManifest.replace("</application>", `
    <activity android:name=".ByeolharuWidgetConfigActivity" android:exported="true">
      <intent-filter><action android:name="android.appwidget.action.APPWIDGET_CONFIGURE"/></intent-filter>
    </activity>
    <service android:name=".ByeolharuWidgetListService" android:exported="false"
      android:permission="android.permission.BIND_REMOTEVIEWS"/>
    </application>`);
}
// Generated Capacitor project has no custom Application. Never overwrite one.
const applicationTag = returnManifest.match(/<application\b[^>]*>/);
assert.ok(applicationTag, "Missing application tag");
if (!applicationTag[0].includes('android:name=".ByeolharuWidgetApplication"')) {
  assert.ok(!/android:name\s*=/.test(applicationTag[0]), "Refusing to replace an existing Application class");
  returnManifest = returnManifest.replace(applicationTag[0], applicationTag[0].replace("<application", '<application android:name=".ByeolharuWidgetApplication"'));
}
// Reconcile registration on every generation, including when reusing a tree.
// Only the system may bind the job. Exclude registration in rollback builds.
returnManifest = returnManifest.replace(/<service\b[^>]*android:name="\.ByeolharuBackgroundSync"[^>]*\/>\s*/g, "");
if (backgroundMode !== "disabled") {
  if (!returnManifest.includes("android.permission.ACCESS_NETWORK_STATE"))
    returnManifest = returnManifest.replace(/<manifest\b[^>]*>/, header => header + '\n    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />');
  returnManifest = returnManifest.replace("</application>", `
    <service android:name=".ByeolharuBackgroundSync" android:exported="true" android:directBootAware="false"
      android:permission="android.permission.BIND_JOB_SERVICE" />
    </application>`);
}
returnManifest = patchWidgetPracticeManifest(returnManifest, widgetPracticeMode(androidVariant()));
if (returnManifest !== initialManifest) writeFileSync(returnManifestPath, returnManifest);

// Both variants use the same Android version contract; their package IDs remain distinct.
const gradlePath = resolve(mobileRoot, "android/app/build.gradle");
const gradle = readFileSync(gradlePath, "utf8");
const updateDependency = "implementation 'com.google.android.play:app-update:2.1.0'";
let versionedGradle = patchGradleVersion(gradle, readAndroidVersion(mobileRoot));
if (!versionedGradle.includes(updateDependency)) {
  assert.equal((versionedGradle.match(/^dependencies \{/gm) || []).length, 1, "Expected one app dependency block");
  versionedGradle = versionedGradle.replace(/^dependencies \{/m, `dependencies {\n    ${updateDependency}`);
}
const billingDependency = "implementation 'com.android.billingclient:billing:8.3.0'";
if (!withBilling) {
  versionedGradle = versionedGradle.replaceAll(billingDependency, "");
  assert.ok(!versionedGradle.includes("com.android.billingclient:"), "Unexpected Billing dependency");
} else if (!versionedGradle.includes(billingDependency)) {
  assert.equal((versionedGradle.match(/^dependencies \{/gm) || []).length, 1);
  versionedGradle = versionedGradle.replace(/^dependencies \{/m, `dependencies {\n    ${billingDependency}`);
}
writeFileSync(gradlePath, versionedGradle);

// Replace Capacitor's default launcher icon in both debug and release variants.
applyLauncherIcons(resolve(mobileRoot, "android/app/src/main"));
applyLaunchScreen(resolve(mobileRoot, "android/app/src/main"));

