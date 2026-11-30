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

test("approved minimalist launch artwork fits the system safe circle and keeps the companion inside the main width", () => {
  const vector = readFileSync(join(root, "native/launch/res/drawable/byeolharu_launch_stars.xml"), "utf8");
  assert.match(vector, /android:width="288dp" android:height="288dp"/);
  assert.match(vector, /android:viewportWidth="108" android:viewportHeight="108"/);
  function attribute(tag, name) {
    const match = tag.match(new RegExp(`android:${name}="([^"]+)"`));
    assert.ok(match, `missing Android attribute: ${name}`);
    return match[1];
  }
  function named(kind, name) {
    const tag = vector.match(new RegExp(`<${kind} android:name="${name}"[^>]*>`));
    assert.ok(tag, `missing ${kind} ${name}`);
    return tag[0];
  }
  function shape(groupName, pathName) {
    const group = named("group", groupName);
    const path = attribute(named("path", pathName), "pathData");
    const sx = Number(attribute(group, "scaleX"));
    const sy = Number(attribute(group, "scaleY"));
    const tx = Number(attribute(group, "translateX"));
    const ty = Number(attribute(group, "translateY"));
    // M/C/Q/Z only: collect vertices and Bézier control points.
    // Convexity of the safe circle makes this a conservative safety bound
    // for the entire outline, not just the endpoints.
    assert.match(path, /^[MCQZ0-9., -]+$/);
    const numbers = path.match(/-?\d+(?:\.\d+)?/g).map(Number);
    assert.equal(numbers.length % 2, 0);
    const points = numbers.filter((_, i) => i % 2 === 0).map((x, i) =>
      [x * sx + tx, numbers[i * 2 + 1] * sy + ty]);
    assert.ok(points.every(([x, y]) => Math.hypot(x - 54, y - 54) < 36), "outline must not hit the platform mask");
    const minX = Math.min(...points.map(p => p[0])), maxX = Math.max(...points.map(p => p[0]));
    const minY = Math.min(...points.map(p => p[1])), maxY = Math.max(...points.map(p => p[1]));
    return {path, sx, sy, tx, ty, minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY};
  }
  const main = shape("minimalMain", "mainStar");
  const companion = shape("minimalCompanion", "smallStar");
  assert.equal(main.path, companion.path, "one cohesive four-point silhouette");
  assert.ok(main.width >= 39 && main.width <= 42, "compact width vs previous 56-unit outline");
  assert.ok(main.width / main.height >= 0.86 && main.width / main.height <= 0.92, "slender, not stretched horizontally");
  assert.ok(Math.abs(main.tx - 54) < 2 && main.ty === 54, "main optical center near screen center");
  assert.ok(companion.sx / main.sx >= 0.22 && companion.sx / main.sx <= 0.24, "companion about 23%");
  assert.ok(companion.maxX < main.maxX && companion.ty < main.ty && companion.tx > main.tx,
    "small star is tucked inside right edge, positioned upper-right");
  const clip = vector.match(/<clip-path[^>]+>/);
  assert.ok(clip);
  assert.equal(attribute(clip[0], "pathData"), main.path, "reflective facets are clipped to outline");
  const halo = named("path", "halo");
  assert.match(attribute(halo, "pathData"), /M24,54 A29,29 .*82,54 A29,29 .*24,54 Z/);
  assert.ok(29 + Math.hypot(53 - 54, 54 - 54) < 36, "halo remains inside safe circle");
  for (const [mode, expectedAlpha] of [["values", 0x14], ["values-night", 0x2e]]) {
    const values = readFileSync(join(root, "native/launch/res", mode, "byeolharu_launch.xml"), "utf8");
    const color = values.match(/name="byeolharu_launch_halo">#([0-9A-F]{2})[0-9A-F]{6}</);
    assert.equal(parseInt(color[1], 16), expectedAlpha, "subtle halo in both system themes");
  }
});

test("in-app loading mark uses the approved launch star silhouette and proportions", () => {
  const native = readFileSync(join(root, "native/launch/res/drawable/byeolharu_launch_stars.xml"), "utf8");
  const loader = readFileSync(join(root, "../components/starlight-loading.tsx"), "utf8");
  const outline = native.match(/android:name="mainStar"\s+android:pathData="([^"]+)"/)?.[1];
  assert.ok(outline);
  assert.ok(loader.includes(`const STAR_OUTLINE = "${outline}"`));
  assert.ok(loader.includes('transform="translate(52.8 54) scale(.219)"'));
  assert.ok(loader.includes('transform="translate(67.45 37) scale(.05037)"'));
  assert.ok(loader.includes('clipPath={`url(#${clip})`}'));
});
