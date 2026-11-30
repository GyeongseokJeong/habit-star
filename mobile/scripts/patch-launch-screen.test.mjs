import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { applyLaunchScreen, patchLaunchManifest } from "./patch-launch-screen.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fixture = '<manifest><application android:theme="@style/AppTheme">' +
  '<activity android:name=".MainActivity" android:theme="@style/AppTheme.NoActionBarLaunch" android:launchMode="singleTask">' +
  '<intent-filter><action android:name="android.intent.action.MAIN" /></intent-filter></activity>' +
  '<activity android:name=".ByeolharuWidgetConfigActivity" android:theme="@style/AppTheme.NoActionBar" />' +
  '</application></manifest>';

test("only MainActivity uses the branded OS splash and patching is idempotent", () => {
  const patched = patchLaunchManifest(fixture);
  assert.equal(patched, fixture.replace("AppTheme.NoActionBarLaunch", "Byeolharu.LaunchTheme"));
  assert.equal(patchLaunchManifest(patched), patched);
  assert.throws(() => patchLaunchManifest(fixture.replace(".MainActivity", ".Unexpected")), /one MainActivity/);
  assert.throws(() => patchLaunchManifest(fixture.replace("AppTheme.NoActionBarLaunch", "Unknown")), /launch theme/);
});

test("both clean Capacitor variants receive the same static/night/Android 12 launch resources", () => {
  const generated = mkdtempSync(join(tmpdir(), "byeolharu-launch-"));
  try {
    writeFileSync(join(generated, "AndroidManifest.xml"), fixture);
    applyLaunchScreen(generated);
    const paths = [
      "values/byeolharu_launch.xml", "values-night/byeolharu_launch.xml",
      "values-v31/byeolharu_launch.xml", "drawable/byeolharu_launch_stars.xml",
      "drawable/byeolharu_launch_icon.xml", "drawable/byeolharu_launch_wordmark.xml",
      "drawable-v31/byeolharu_launch_icon.xml", "animator/byeolharu_launch_glow.xml",
    ];
    for (const path of paths) {
      assert.deepEqual(readFileSync(join(generated, "res", path)), readFileSync(join(root, "native/launch/res", path)));
    }
    assert.match(readFileSync(join(generated, "res", paths[0]), "utf8"), /#F7F6F2/);
    assert.match(readFileSync(join(generated, "res", paths[0]), "utf8"), /postSplashScreenTheme/);
    assert.match(readFileSync(join(generated, "res", paths[1]), "utf8"), /#0C111B/);
    assert.match(readFileSync(join(generated, "res", paths[2]), "utf8"), /android:windowSplashScreenBrandingImage/);
    assert.match(readFileSync(join(generated, "res", paths[6]), "utf8"), /animated-vector/);
    applyLaunchScreen(generated);
    assert.equal(readFileSync(join(generated, "AndroidManifest.xml"), "utf8"), patchLaunchManifest(fixture));
  } finally {
    rmSync(generated, { recursive: true, force: true });
  }
});
