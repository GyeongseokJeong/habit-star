import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const java = readFileSync(resolve(root, "native/MainActivity.java.template"), "utf8");
const patcher = readFileSync(resolve(root, "scripts/patch-android.mjs"), "utf8");
const config = readFileSync(resolve(root, "capacitor.config.ts"), "utf8");
const settingsJava = readFileSync(resolve(root, "native/ByeolharuDeviceSettingsPlugin.java.template"), "utf8");

assert.match(java, /extends BridgeActivity/);
for (const method of ["onResume", "onPause", "onDestroy"]) {
  assert.match(java, new RegExp(`public void ${method}\\(\\)`), `Capacitor BridgeActivity requires public ${method}`);
}
assert.match(java, /getOnBackPressedDispatcher\(\)/);
assert.match(java, /view\.canGoBack\(\)/);
assert.match(java, /view\.goBack\(\)/);
assert.ok(java.includes("moveTaskToBack(true)"));
assert.match(java, /BACK_EXIT_WINDOW_MS = 2000L/);
assert.ok(java.includes("SystemClock.uptimeMillis()"));
assert.match(java, /lastRootBackAt = 0L/);
assert.ok(java.includes('Toast.makeText(this, "한 번 더 누르면 앱을 종료해요"'));
assert.match(java, /handler\.removeCallbacks\(themeSync\)/);
assert.match(java, /setAppearanceLightStatusBars\(light\)/);
assert.match(java, /setAppearanceLightNavigationBars\(light\)/);
assert.match(java, /getPackageName\(\)\.endsWith\("\.packagedgueststep9"\)/);
assert.match(java, /WindowCompat\.setDecorFitsSystemWindows\(getWindow\(\), false\)/);
assert.match(java, /ViewCompat\.setOnApplyWindowInsetsListener\(content/);
assert.match(java, /WindowInsetsCompat\.Type\.systemBars\(\)/);
assert.match(java, /WindowInsetsCompat\.Type\.displayCutout\(\)/);
assert.match(java, /content\.setPadding\(bars\.left, bars\.top, bars\.right, bars\.bottom\)/);
assert.match(java, /\.setInsets\(types, Insets\.NONE\)/);
assert.match(config, /plugins:\s*\{\s*SystemBars:\s*\{\s*insetsHandling:\s*"disable"/, "Native and CSS insets must not overlap");

assert.match(patcher, /assert\.equal\(\s*targetPackage,/, "Patcher must verify the exact installed package");
assert.match(java, /__GUEST_SETTINGS_PLUGIN_REGISTER__/);
assert.match(patcher, /registerPlugin\(ByeolharuDeviceSettingsPlugin\.class\);/);
assert.ok(java.indexOf("__GUEST_SETTINGS_PLUGIN_REGISTER__") < java.indexOf("super.onCreate(state)"),
  "Capacitor plugin registration placeholder must precede bridge initialization");

assert.match(settingsJava, /@CapacitorPlugin\(name = "ByeolharuDeviceSettings"\)/);
assert.match(settingsJava, /Settings\.ACTION_APP_NOTIFICATION_SETTINGS/);
assert.match(settingsJava, /Settings\.EXTRA_APP_PACKAGE/);
assert.match(settingsJava, /getContext\(\)\.getPackageName\(\)/);
assert.match(settingsJava, /call\.resolve\(\)/);
const packagePolicy = readFileSync(new URL("./android-release-version.mjs",import.meta.url),"utf8");
assert.match(patcher, /androidPackage\(androidVariant\(\)\)/);
assert.ok(packagePolicy.includes('debug: "io.github.gyeongseokjeong.byeolharu.packagedgueststep9"'));
assert.ok(packagePolicy.includes('release: "app.byeolharu.android"'));
assert.ok(packagePolicy.includes('QA_PACKAGE = "app.byeolharu.android.qa"'));
assert.match(patcher, /ByeolharuDeviceSettingsPlugin\.java\.template/);


function javaStringConstant(name) {
  const anchor = `private static final String ${name} =`;
  const start = java.indexOf(anchor);
  assert.ok(start >= 0, `Missing ${name}`);
  const lines = java.slice(start + anchor.length).split("\n");
  const pieces = [];
  for (const line of lines) {
    const piece = line.trim();
    if (!piece) continue;
    const last = piece.endsWith(";");
    const quoted = piece.replace(/\s*\+?;?$/, "");
    pieces.push(JSON.parse(quoted));
    if (last) break;
  }
  return pieces.join("");
}

const backScript = javaStringConstant("HANDLE_IN_APP_BACK_JS");
const launchScript = javaStringConstant("READ_LAUNCH_SURFACE_JS");
function runLaunchSurface(surface, { fallback = false, errors = [] } = {}) {
  return runInNewContext(launchScript, {
    window: { __byeolharuStartupErrors: errors },
    document: {
      getElementById: id => {
        assert.equal(id, "byeolharu-startup-error");
        return fallback ? {} : null;
      },
      querySelector: selector => {
        assert.equal(selector, ".byeolharu[data-launch-surface]");
        return surface === null ? null : {
          getAttribute: name => {
            assert.equal(name, "data-launch-surface");
            return surface;
          },
        };
      },
    },
  });
}
assert.equal(runLaunchSurface(null), "preparing"); // no committed React surface
assert.equal(runLaunchSurface("preparing"), "preparing"); // first local/cloud read
assert.equal(runLaunchSurface("presentable"), "presentable"); // usable home or recovery
assert.equal(runLaunchSurface("unexpected"), "preparing");
assert.equal(runLaunchSurface(null, { errors: ["broken bundled asset"] }), "preparing",
  "An error flag alone is not a drawable recovery screen");
assert.equal(runLaunchSurface(null, { fallback: true }), "presentable");
assert.equal(runLaunchSurface("preparing", { fallback: true, errors: ["old error"] }), "preparing",
  "The current React surface wins over stale fallback/error state");
const shell = readFileSync(resolve(root, "packaged-guest/index.html"), "utf8");
assert.match(shell, /panel\.id = "byeolharu-startup-error"/);
assert.ok(java.indexOf("SplashScreen.installSplashScreen(this)") < java.indexOf("super.onCreate(state)"));
assert.match(java, /LAUNCH_HOLD_MIN_MS = 1000L/);
assert.match(java, /LAUNCH_HOLD_MAX_MS = 2000L/);
assert.match(java, /LAUNCH_FADE_MS = 200L/);
assert.match(java, /handler\.postAtTime\(launchCheck, launchStartedAt \+ LAUNCH_HOLD_MIN_MS\)/);
assert.match(java, /splash\.setOnExitAnimationListener\(this::onLaunchSplashExit\)/);
assert.match(java, /Math\.min\(LAUNCH_FADE_MS, launchDeadline - SystemClock\.uptimeMillis\(\)\)/);
assert.match(java, /ValueAnimator\.areAnimatorsEnabled\(\)/);
assert.match(java, /provider\.remove\(\)/);
assert.match(java, /state == null && isPlainLauncherIntent\(getIntent\(\)\)/);
assert.match(java, /setKeepOnScreenCondition\(\(\) -> launchHolding && SystemClock\.uptimeMillis\(\) < launchDeadline\)/);
assert.match(java, /handler\.postAtTime\(launchTimeout, launchDeadline\)/);
assert.match(java, /view\.postVisualStateCallback\(/);
assert.match(java, /public void onPause\(\) \{\s*cancelLaunch\(\)/);
assert.match(java, /public void onDestroy\(\) \{\s*cancelLaunch\(\)/);
assert.match(java, /if \(!isPlainLauncherIntent\(intent\)\) cancelLaunch\(\)/);
assert.match(patcher, /applyLaunchScreen\(resolve\(mobileRoot, "android\/app\/src\/main"\)\)/);
assert.match(java, /view\.evaluateJavascript\(HANDLE_IN_APP_BACK_JS/, "Android must use the in-app navigation dispatcher");
assert.ok(backScript.indexOf("dialog[open]") < backScript.indexOf(".byeolharu.reflection-layout"),
  "A modal over the reflection must close before navigating to the calendar");
const themeScript = javaStringConstant("READ_THEME_JS");

function runBack({ updateBack = null, dialog = null, stack = [], focused = null, confirmDialog = null, reflection = null, timeline = null, recap = null, archiveBack = null, selected = null, interacted = false } = {}) {
  const clicks = [];
  const all = { click: () => clicks.push("all") };
  const guard = { __byeolharuBackInteraction: interacted };
  const document = {
    activeElement: { closest: selector => selector === "dialog[open]" ? focused : null },
    querySelectorAll: selector => selector === "dialog[open]" ? (dialog ? [dialog] : stack) : [],
    querySelector: selector => {
      if (selector === ".byeolharu-confirm-dialog[open]") return confirmDialog;
      if (selector === "dialog[open] [data-update-back]") return updateBack;
      if (selector === ".byeolharu.reflection-layout") return reflection;
      if (selector === ".byeolharu.timeline-layout") return timeline;
      if (selector === ".byeolharu .rec-page") return recap;
      if (selector === "[role=tab][aria-selected=true]") return selected;
      return null;
    },
    getElementById: id => {
      if (id === "rec-back") return archiveBack ?? recap?.querySelector("#rec-back");
      return id === "tab-all" ? all : null;
    },
    addEventListener: () => {},
  };
  const result = runInNewContext(backScript, { document, window: guard });
  return { result, clicks, interacted: guard.__byeolharuBackInteraction };
}
const updateClicks=[];
assert.equal(runBack({updateBack:{click:()=>updateClicks.push("tour")},dialog:{}}).result,"handled");
assert.deepEqual(updateClicks,["tour"],"Back closes the tour before the underlying settings dialog");
assert.equal(runBack().result, "root", "No intermediate screen means the native root-exit guard");
assert.equal(runBack({ interacted: true }).result, "root-changed",
  "Interactions must invalidate the previous exit confirmation");
assert.equal(runBack({ selected: { id: "tab-all" } }).result, "root",
  "All habits is the only root routine tab");
for (const tab of ["tab-morning", "tab-day", "tab-night", "tab-matrix"]) {
  const result = runBack({ selected: { id: tab } });
  assert.equal(result.result, "handled", `Back from ${tab} must return to all habits`);
  assert.deepEqual(result.clicks, ["all"]);
}
const fromReflection = { querySelector: selector => selector === "#weekly-reflection-back"
  ? { click: () => { fromReflection.clicks++; } } : null, clicks: 0 };
assert.equal(runBack({ reflection: fromReflection, selected: { id: "tab-matrix" } }).result, "handled");
assert.equal(fromReflection.clicks, 1);
assert.equal(runBack({ reflection: { querySelector: () => null } }).result, "handled",
  "Never exit when a reflection is open even if its return button is missing");
const fromTimeline = { querySelector: selector => selector === "#habit-timeline-back"
  ? { click: () => { fromTimeline.clicks++; } } : null, clicks: 0 };
assert.equal(runBack({ timeline: fromTimeline, selected: { id: "tab-matrix" } }).result, "handled");
assert.equal(fromTimeline.clicks, 1);
assert.equal(runBack({ timeline: { querySelector: () => null } }).result, "handled",
  "Never exit when a timeline is open even if the return button is missing");
// Cards and both recap levels share the React back button. The tab strip
// is normally unmounted, but a visible tab must never steal the event either.
const recapClicks = [];
const recap = { querySelector: selector => selector === "#rec-back"
  ? { click: () => recapClicks.push("back") } : null };
for (const selected of [null, { id: "tab-matrix" }]) {
  const result = runBack({ recap, selected });
  assert.equal(result.result, "handled", "Back from a recap must not exit the app");
  assert.deepEqual(result.clicks, [], "A recap must not switch to all habits");
}
assert.deepEqual(recapClicks, ["back", "back"], "Dispatch exactly one React back action per press");
// ReviewNav is a sibling of the archive article, not its descendant.
let archiveClicks = 0;
const archiveBack = { click: () => { archiveClicks++; } };
const archive = runBack({
  recap: { querySelector: () => null },
  archiveBack,
  selected: { id: "review-vault" },
});
assert.equal(archive.result, "handled");
assert.equal(archiveClicks, 1, "Archive Back must activate the shared header exactly once");
assert.deepEqual(archive.clicks, [], "Archive Back must preserve the original home tab");
const pendingRecap = runBack({ recap: { querySelector: () => null }, selected: { id: "tab-matrix" } });
assert.equal(pendingRecap.result, "handled");
assert.deepEqual(pendingRecap.clicks, [], "Never leave a recap while its controls are mounting");
const dialogClicks = [];
const modal = {
  querySelector: selector => {
    if (selector === "button.modal-back") return { click: () => dialogClicks.push("back") };
    if (selector === ".modal-top button:last-child") return { click: () => dialogClicks.push("close") };
    return null;
  },
};
const layers = [];
const layer = name => ({
  querySelector: selector => selector === "button.modal-back" ? { click: () => layers.push(name) } : null,
});
const accountLayer = layer("account"), storeLayer = layer("store"), sheetLayer = layer("sheet");
assert.equal(runBack({ stack: [storeLayer, accountLayer], focused: storeLayer }).result, "handled");
assert.equal(runBack({ stack: [accountLayer, storeLayer, sheetLayer] }).result, "handled");
assert.equal(runBack({ stack: [accountLayer, storeLayer] }).result, "handled");
assert.deepEqual(layers, ["store", "sheet", "store"], "Back must close only the foreground dialog, including after focus leaves a button");
const keepClicks = [];
const confirmPrompt = {
  querySelector: selector => selector === "[data-confirm-cancel]"
    ? { click: () => keepClicks.push("continue") } : null,
};
assert.equal(runBack({ confirmDialog: confirmPrompt, dialog: modal, reflection: fromReflection }).result, "handled");
assert.deepEqual(keepClicks, ["continue"], "Native Back must dismiss only the top-layer confirmation");
assert.deepEqual(dialogClicks, [], "Underlying editor must not close while its confirmation is open");
assert.equal(runBack({ confirmDialog: { querySelector: () => null }, dialog: modal }).result, "handled",
  "Do not fall through to editor/exit if confirmation controls are briefly missing");
assert.ok(backScript.indexOf(".byeolharu-confirm-dialog[open]") < backScript.indexOf("dialog[open]"),
  "Shared confirmation always takes priority over the underlying page");
assert.equal(runBack({ dialog: modal, reflection: fromReflection }).result, "handled");
assert.deepEqual(dialogClicks, ["back"], "Account detail must return to its parent first");
assert.equal(fromReflection.clicks, 1, "Dialog takes priority over reflection");
assert.equal(runBack({ timeline: fromTimeline, dialog: { querySelector: () => ({ click: () => {} }) } }).result, "handled");
assert.equal(fromTimeline.clicks, 1, "Picker takes priority over timeline");
assert.equal(runBack({ recap, timeline: fromTimeline }).result, "handled");
assert.equal(fromTimeline.clicks, 2, "Return from the timeline before leaving its recap");

assert.equal(recapClicks.length, 2, "An overlaid screen must not also pop the recap");
assert.ok(backScript.indexOf("dialog[open]") < backScript.indexOf(".byeolharu.timeline-layout"));
assert.ok(backScript.indexOf(".byeolharu.timeline-layout") < backScript.indexOf("[role=tab][aria-selected=true]"));

assert.equal(runBack({ recap, dialog: { querySelector: selector => selector === ".modal-top button:last-child"
  ? { click: () => dialogClicks.push("close") } : null } }).result, "handled");
assert.deepEqual(dialogClicks, ["back", "close"]);
assert.equal(recapClicks.length, 2, "Back closes the dialog without leaving the recap");
assert.equal(runBack({ dialog: { querySelector: () => null } }).result, "handled",
  "Missing modal controls must never fall through to exit");
assert.ok(backScript.indexOf("dialog[open]") < backScript.indexOf(".byeolharu.reflection-layout"));
assert.ok(backScript.indexOf(".byeolharu.reflection-layout") < backScript.indexOf("[role=tab][aria-selected=true]"));
assert.ok(java.indexOf("if (view.canGoBack())") < java.indexOf("handleRootBack();", java.indexOf("if (view.canGoBack())")),
  "WebView history must be resolved before the root double-back guard");
assert.ok(java.includes(String.raw`if ("\"handled\"".equals(result))`));
assert.ok(java.includes("void handleRootBack()"));
assert.ok(/lastRootBackAt = 0L;\s*foreground = false;/.test(java));

function runTheme(value) {
  return runInNewContext(themeScript, {
    document: {
      querySelector: () => value === null ? null : { classList: { contains: () => value === "dark" } },
      documentElement: { dataset: { byeolharuTheme: value === "dark" ? "dark" : "" } },
    },
  });
}
assert.equal(runTheme("dark"), "dark");
assert.equal(runTheme("light"), "light");
assert.equal(runTheme(null), "unknown");
console.log("Native back: dialog > reflection/timeline > recap > routine tab > history > 2-second root exit, theme OK (not a device test)");

const widget = readFileSync(resolve(root, "native/widgets/ByeolharuWidgetProvider.java.template"), "utf8");
const configActivity = readFileSync(resolve(root,"native/widgets/ByeolharuWidgetConfigActivity.java.template"),"utf8");
assert.match(settingsJava, /publishWidgetSummary/);
assert.match(patcher, /ByeolharuWidgetProvider/);
assert.match(patcher, /android:permission="android.permission.BIND_REMOTEVIEWS"/);
assert.match(widget, /FLAG_IMMUTABLE/);
assert.match(widget, /setOnClickPendingIntent\(R.id.widget_home,/);
assert.match(widget, /expiry > now/);
assert.match(widget, /getNoBackupFilesDir/);
assert.match(widget, /anyConfigured\(c\)/);
assert.match(configActivity, /consent.isChecked\(\)/);
assert.match(configActivity, /existing=prefs.contains\(id\+":consent"\)/);
assert.match(configActivity, /save.setEnabled\(existing \|\| consent.isChecked\(\)\)/);
assert.match(configActivity, /save.setEnabled\(existing \|\| checked\)/);
assert.match(configActivity, /saveOptions\(this,id,consent.isChecked\(\)/);
assert.match(widget, /putBoolean\(id\+":consent",consent\)/);
assert.match(widget, /if \(!anyConfigured\(c\)\) \{ clear\(c\); return null; \}/);
assert.match(widget, /setViewVisibility\(R.id.widget_content,ready\?View.VISIBLE:View.GONE\)/);
assert.match(widget, /setViewVisibility\(R.id.widget_unavailable,!ready\?View.VISIBLE:View.GONE\)/);
assert.match(widget, /setViewVisibility\(R.id.widget_private,!consent\?View.VISIBLE:View.GONE\)/);
assert.match(widget, /setViewVisibility\(R.id.widget_load,consent&&!ready\?View.VISIBLE:View.GONE\)/);
assert.match(widget, /setOnClickPendingIntent\(R.id.widget_load,consent&&!ready\?openApp:null\)/);
assert.match(widget, /setTextViewText\(R.id.widget_empty,all.isEmpty\(\)\?"예정된 습관이 없어요":"모든 실천을 마쳤어요"\)/);
assert.match(configActivity, /습관이 보이지 않으면 위젯에서 앱을 열어 주세요/);
// Evaluate the actual source predicates for all projection/consent combinations.
// A revoked widget must never show stale collection rows or the load action.
const visibleWhen = id => widget.match(new RegExp("setViewVisibility\\(R.id." + id + ",([^?]+)\\?View.VISIBLE:View.GONE\\)"))?.[1];
for (const [consent,data,expected] of [
  [false,false,[false,true,true,false]],
  [false,true,[false,true,true,false]],
  [true,false,[false,true,false,true]],
  [true,true,[true,false,false,false]],
]) {
  const ready = consent && data;
  const actual = ["widget_content","widget_unavailable","widget_private","widget_load"].map(id => {
    const expr=visibleWhen(id);
    assert.ok(expr, id+" predicate");
    return runInNewContext(expr,{consent,ready});
  });
  assert.deepEqual(actual,expected);
}

const widgetService = readFileSync(resolve(root,"native/widgets/ByeolharuWidgetListService.java.template"),"utf8");
assert.match(widgetService, /if\(!ByeolharuWidgetProvider.configured\(c,id\)\|\|position/);
assert.doesNotMatch(widget, /habitId|memberId|memo|userId|authToken/);
for(const [kind,height] of [["mini",2],["compact",3]]){
 const info=readFileSync(resolve(root,`native/widgets/xml/byeolharu_widget_${kind}_info.xml`),"utf8");
 assert.ok(info.includes('android:targetCellWidth="2"'));
 assert.ok(info.includes(`android:targetCellHeight="${height}"`));
 assert.match(info,/ByeolharuWidgetConfigActivity/);
}
for(const theme of ["dark","light"]){
 const layout=readFileSync(resolve(root,`native/widgets/layout/byeolharu_widget_${theme}.xml`),"utf8");
 assert.match(layout,/widget_list/);
 assert.match(layout,/widget_count/);
 assert.match(layout,/widget_content" android:visibility="gone"/);
 assert.match(layout,/widget_private/);
 const header=layout.match(/<LinearLayout\b[^>]*android:id="@\+id\/widget_header"[^>]*>/)?.[0];
 assert.ok(header, theme+" widget header missing");
 const height=Number(header.match(/android:layout_height="(\d+)dp"/)?.[1]);
 assert.equal(height,48, theme+" V12 header must be 48dp");
 assert.match(header,/android:layout_width="match_parent"/);
 assert.match(layout,/android:paddingStart="6dp" android:paddingEnd="8dp" android:paddingTop="4dp" android:paddingBottom="4dp"/);
}
console.log("Compact widget layout, configuration and privacy source contracts OK (not a launcher test)");

// Warm practice uses the compiled variant capability and never launches an Activity or rewrites cache on tap.
assert.match(widget,/ApplicationInfo.FLAG_DEBUGGABLE/);
assert.match(widget,/if\(debuggable\(c\)\) return true;[\s\S]*if\(!"app\.byeolharu\.android"\.equals\(c.getPackageName\(\)\)\) return false;/);
assert.match(widget,/PackageManager\.GET_META_DATA[\s\S]*Boolean\.TRUE\.equals\(meta.get\("app\.byeolharu\.widget\.RELEASE_DIRECT_PRACTICE"\)\)/);
assert.match(patcher,/patchWidgetPracticeManifest\(returnManifest, widgetPracticeMode\(androidVariant\(\)\)\)/);

assert.match(widget,/setPendingIntentTemplate\(R.id.widget_list/);
assert.match(widget,/new Intent\(c,Mini.class\).setAction\(PRACTICE\)/);
assert.match(widget,/currentKey\(c,request.widget,request.key\)/);
assert.match(widget,/request.broadcast.finish\(\)/);
assert.match(settingsJava,/hasListeners\("widgetPracticeRequest"\)/);
assert.match(widgetService,/setOnClickFillInIntent\(R.id.widget_check/);
const actionRow=readFileSync(resolve(root,"native/widgets/layout/byeolharu_widget_row_action.xml"),"utf8");
assert.match(actionRow,/widget_check" android:layout_width="48dp" android:layout_height="48dp"/);

// V6: one theme contract for parent and row adapter; no independent night lookup.
assert.match(widget,/setColorStateList\(R.id.widget_root,"setBackgroundTintList"/);
assert.match(widget,/v.setColorInt\(id,"setTextColor"/);
assert.match(widget,/v.setIcon\(id,"setImageIcon"/);
assert.match(widget,/putExtra\("renderTheme",theme\)/);
assert.match(widgetService,/getStringExtra\("renderTheme"\)/);
assert.doesNotMatch(widgetService,/ByeolharuWidgetProvider.dark\(c,id\)/);
assert.doesNotMatch(widgetService,/setTextViewText\(R.id.widget_check/);
assert.match(patcher,/android:name="\.ByeolharuWidgetApplication"/);
const appTemplate=readFileSync(resolve(root,"native/widgets/ByeolharuWidgetApplication.java.template"),"utf8");
assert.match(appTemplate,/onConfigurationChanged\(Configuration config\)/);
assert.match(appTemplate,/ByeolharuWidgetProvider.refreshAll\(this\)/);
for(const theme of ["dark","light"])for(const state of ["check","circle"]){
 const icon=readFileSync(resolve(root,`native/widgets/drawable/byeolharu_widget_${state}_${theme}.xml`),"utf8");
 assert.match(icon,/android:width="22dp" android:height="22dp"/);
 assert.match(icon,/<path /);
}
assert.match(actionRow,/<ImageView android:id="@\+id\/widget_check"/);


// Host reapply: fixed modes must also emit all themed actions. Exercise the
// exact pure Java selection expression (also valid JS after equals mapping).
const themeExpression=widget.match(/static <T> T themeValue\([^)]*\) \{\s*return ([^;]+);/)?.[1];
assert.ok(themeExpression);
const expression=themeExpression.replace(/"([^"]+)"\.equals\(theme\)/g,'theme === "$1"');
for(const [theme,night,expected] of [
 ["system",false,"L"],["system",true,"D"],
 ["light",false,"L"],["light",true,"L"],
 ["dark",false,"D"],["dark",true,"D"],
]){
 assert.equal(runInNewContext(expression,{theme,night,light:"L",dark:"D"}),expected);
}
const render=widget.slice(widget.indexOf("static void render(Context"));
assert.match(render,/if \(Build.VERSION.SDK_INT>=31\) \{\s*\/\/[^\n]*\n\s*\/\/[^\n]*\n\s*v.setColorStateList\(R.id.widget_root/);
assert.match(render,/themeValue\(theme,false,"#FFFCF7","#1C2233"\)/);
assert.match(render,/themeValue\(theme,true,"#FFFCF7","#1C2233"\)/);
assert.match(render,/\}\s*homeIcon\(c,v,theme\)/);
for(const id of ["label","count","empty","private"])
 assert.ok(render.includes("textColor(v,R.id.widget_"+id+",theme,"));
assert.doesNotMatch(widget,/if \("system"\.equals\(theme\)&&Build.VERSION.SDK_INT>=31\)/);

// V6-2: native direct choice, draft-only synthetic preview, system chrome.
assert.doesNotMatch(configActivity,/\bSpinner\b/);
assert.match(configActivity,/RadioGroup/);
assert.match(configActivity,/new Switch\(this\)/);
assert.match(configActivity,/미리보기 · 예시 습관/);
assert.match(configActivity,/onSaveInstanceState/);
assert.match(configActivity,/setStatusBarColor/);
assert.match(configActivity,/setNavigationBarColor/);
assert.match(configActivity,/FILTERS\[filterIndex\],completionMode,THEMES\[themeIndex\]/);
assert.equal((configActivity.match(/ByeolharuWidgetProvider.saveOptions\(/g)||[]).length,1);


// API 24/25 cannot use dark navigation icons. The palette and icon flag
// must share the same condition; status bar remains independent.
const navExpr=configActivity.match(/boolean lightNavigation=([^;]+);/)?.[1];
assert.ok(navExpr);
for(const sdk of [24,25,26,35]){
 for(const night of [false,true]){
  assert.equal(runInNewContext(navExpr.replace("android.os.Build.VERSION.SDK_INT","sdk"),{sdk,night}),!night&&sdk>=26);
 }
}
assert.match(configActivity,/setNavigationBarColor\(lightNavigation\?bg:color\("#171D29"\)\)/);
assert.match(configActivity,/if\(lightNavigation\)flags\|=View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR/);
assert.match(configActivity,/setStatusBarColor\(bg\)/);


// P2 accessibility: custom interactive controls must retain visible
// enabled focus and press states; the ordinary drawable is the last fallback.
const controlBg=configActivity.slice(configActivity.indexOf("private StateListDrawable controlBackground"),configActivity.indexOf("private TextView text"));
assert.match(controlBg,/focused.setStroke\(dp\(3\),focusColor\)/);
assert.match(controlBg,/states.addState\(new int\[\]\{android.R.attr.state_enabled,android.R.attr.state_focused\},focused\)/);
assert.match(controlBg,/states.addState\(new int\[\]\{android.R.attr.state_enabled,android.R.attr.state_pressed\},pressed\)/);
assert.ok(controlBg.indexOf("state_focused")<controlBg.indexOf("state_pressed"));
assert.ok(controlBg.indexOf("state_pressed")<controlBg.indexOf("new int[]{},shape"));
for(const control of ["back","control","save"]){
 assert.ok(configActivity.includes(control+".setBackgroundTintList(null);"+control+".setBackground(controlBackground("),control+" missing explicit focus styling");
}
assert.match(configActivity,/save.setBackground\(controlBackground\(color\(night\?"#AA9ACB":"#62547E"\),0,12,color\(night\?"#302D38":"#FFFFFF"\)\)\)/);


// V11 adaptive widgets: preserve both provider identities and initial cells;
// the host measures one flexible layout, no assumed cell-to-dp conversion.
for(const [kind,initialHeight] of [["mini",2],["compact",3]]){
 const info=readFileSync(resolve(root,"native/widgets/xml/byeolharu_widget_"+kind+"_info.xml"),"utf8");
 assert.match(info,/android:resizeMode="horizontal\|vertical"/);
 assert.match(info,/android:minResizeWidth="110dp"/);
 assert.match(info,/android:minResizeHeight="110dp"/);
 assert.ok(info.includes('android:targetCellHeight="'+initialHeight+'"'));
}
// Only Compact is discoverable on launchers respecting the Android picker
// hint; Mini remains registered for installed instances and legacy PendingIntents.
const compactInfo=readFileSync(resolve(root,"native/widgets/xml/byeolharu_widget_compact_info.xml"),"utf8");
const miniInfo=readFileSync(resolve(root,"native/widgets/xml/byeolharu_widget_mini_info.xml"),"utf8");
assert.match(compactInfo,/android:widgetFeatures="reconfigurable"/);
assert.match(miniInfo,/android:widgetFeatures="reconfigurable\|hide_from_picker"/);
for(const info of [compactInfo,miniInfo]){
 assert.match(info,/android:initialLayout="@layout\/byeolharu_widget_dark"/);
 assert.match(info,/android:previewLayout="@layout\/byeolharu_widget_picker_preview"/);
 assert.match(info,/android:previewImage="@drawable\/byeolharu_widget_picker_preview"/);
}
const picker=readFileSync(resolve(root,"native/widgets/layout/byeolharu_widget_picker_preview.xml"),"utf8");
assert.match(picker,/android:text="2\/4"/);
assert.equal((picker.match(/android:contentDescription="완료"/g)||[]).length,2);
assert.equal((picker.match(/android:contentDescription="미완료"/g)||[]).length,2);
assert.doesNotMatch(picker,/widget_list|widget_private|widget_load|ListView|onClick/);
const pickerFallback=readFileSync(resolve(root,"native/widgets/drawable-nodpi/byeolharu_widget_picker_preview.png"));
assert.equal(pickerFallback.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
const patchSource=readFileSync(resolve(root,"scripts/patch-android.mjs"),"utf8");
assert.match(patchSource,/\["Compact", "byeolharu_widget_compact_info", "별하루 · 습관"\]/);
assert.match(patchSource,/\["Mini", "byeolharu_widget_mini_info", "별하루 · 미니"\]/);
assert.match(patchSource,/"drawable-nodpi"/);
assert.match(patchSource,/"ByeolharuWidgetPreview"/);
const resizeHandler=widget.slice(widget.indexOf("public void onAppWidgetOptionsChanged"),widget.indexOf("@Override public void onDeleted"));
assert.match(resizeHandler,/synchronized \(ByeolharuWidgetProvider.class\)/);
assert.match(resizeHandler,/if \(owns\(c,id\)\) render\(c,id,read\(c\)\)/);
assert.doesNotMatch(resizeHandler,/refreshAll|saveOptions|\.edit\(|publish\(|\.clear\(|schedule\(/);
assert.match(widget,/new ComponentName\(c, Mini.class\)/);
assert.match(widget,/new ComponentName\(c, Compact.class\)/);
for(const theme of ["dark","light"]){
 const layout=readFileSync(resolve(root,"native/widgets/layout/byeolharu_widget_"+theme+".xml"),"utf8");
 assert.match(layout,/widget_content" android:visibility="gone" android:layout_width="match_parent" android:layout_height="0dp" android:layout_weight="1"/);
 assert.match(layout,/widget_list" android:layout_width="match_parent" android:layout_height="match_parent"/);
 assert.match(layout,/android:requiresFadingEdge="vertical" android:fadingEdgeLength="6dp"/);
}
for(const kind of ["row","row_action"]){
 const xml=readFileSync(resolve(root,"native/widgets/layout/byeolharu_widget_"+kind+".xml"),"utf8");
 assert.match(xml,/<LinearLayout[^>]*android:layout_height="wrap_content" android:minHeight="48dp"/);
 assert.match(xml,/widget_title"[^>]*android:layout_weight="1"[^>]*android:textSize="14sp" android:maxLines="2" android:ellipsize="end"/);
 assert.match(xml,/widget_check" android:layout_width="(?:28|48)dp" android:layout_height="48dp"/);
}
assert.match(widgetService,/public int getCount\(\)\{return ByeolharuWidgetProvider.configured\(c,id\)\?rows.size\(\):0;\}/);
console.log("V11 adaptive resize and row source contracts OK (not a launcher test)");


// Compact settings: independent, complete synthetic preview, not a host
// dimensions replica. Runtime resize assertions above remain unchanged.
assert.doesNotMatch(configActivity,/getAppWidgetOptions|OPTION_APPWIDGET_SIZES|previewRows|previewRowCapacity|previewScale/);
assert.match(configActivity,/stage.addView\(preview\);sizePreview\(\)/);
assert.match(configActivity,/Math.min\(280,Math.max\(1,getResources\(\).getConfiguration\(\).screenWidthDp-64\)\)/);
assert.match(configActivity,/preview.setMinimumHeight\(dp\(36\+4\*32\+16\)\)/);
assert.match(configActivity,/실제 표시 개수는 홈 화면 위젯 크기에 따라 달라집니다/);
const samplePreview=configActivity.slice(configActivity.indexOf("private void refreshPreview"),configActivity.indexOf("private void updateApplyHint"));
assert.doesNotMatch(samplePreview,/ByeolharuWidgetProvider.read|cache\(|consent.isChecked\(\)|saveOptions\(/);
assert.match(samplePreview,/ByeolharuWidgetProvider.group\(null\)/);
assert.match(samplePreview,/ByeolharuWidgetPreview.forGroup\(group\)/);
assert.match(samplePreview,/for\(ByeolharuWidgetPreview.Sample sample:samples.visible\(completionMode\)\)/);
assert.match(samplePreview,/previewText\(samples.progress\(\)/);
assert.match(samplePreview,/기기 시간 기준/);
assert.match(samplePreview,/description.append\(sample.title\).append\(sample.completed\?/);
assert.match(configActivity,/preview.setAccessibilityLiveRegion\(View.ACCESSIBILITY_LIVE_REGION_POLITE\)/);
assert.match(configActivity,/group.check\(group.getChildAt\(selected\).getId\(\)\);syncChoices\(group,labels\)/);
assert.match(configActivity,/group.setOnCheckedChangeListener\(\(g,id\)->\{\s*syncChoices\(g,labels\)/);
assert.match(configActivity,/for\(int i=0;i<labels.length;i\+\+\)updateChoice\(\(RadioButton\)group.getChildAt\(i\),labels\[i\]\)/);
assert.doesNotMatch(configActivity,/clearCheck\(|b.setOnCheckedChangeListener/);
assert.match(configActivity,/choices\(root,LABELS,filterIndex,null,/);
assert.match(configActivity,/measure.getPaint\(\).measureText\("✓ "\+label\)/);
assert.match(configActivity,/required\*labels.length\+dp\(2\*\(labels.length-1\)\)<=available/);
assert.match(configActivity,/group.setOrientation\(horizontal\?LinearLayout.HORIZONTAL:LinearLayout.VERTICAL\)/);
assert.match(configActivity,/b.setMinHeight\(dp\(48\)\)/);
assert.match(configActivity,/screen.addView\(scroll,new LinearLayout.LayoutParams\(-1,0,1\)\)/);
assert.match(configActivity,/screen.addView\(footer,new LinearLayout.LayoutParams\(-1,-2\)\)/);
assert.match(configActivity,/footer.addView\(save,/);
assert.match(configActivity,/getInsets\(WindowInsets.Type.systemBars\(\)\|WindowInsets.Type.displayCutout\(\)\)/);
assert.match(configActivity,/v.setPadding\(bars.left,bars.top,bars.right,bars.bottom\)/);
assert.match(configActivity,/b.setButtonDrawable\(\(Drawable\)null\)/);
assert.match(configActivity,/b.setBackground\(choiceBackground\(\)\)/);
assert.match(configActivity,/b.setText\(\(b.isChecked\(\)\?"✓ ":""\)\+label\)/);
assert.match(configActivity,/checked,android.R.attr.state_focused/);
assert.match(configActivity,/checked,android.R.attr.state_pressed/);
assert.match(configActivity,/states.addState\(new int\[\]\{checked\},shape\(fill,0,9\)\)/);
assert.match(configActivity,/표시 동의 후 위젯을 추가할 수 있어요/);
assert.match(configActivity,/적용하면 홈 화면의 습관이 숨겨집니다/);
assert.match(configActivity,/if\(!ByeolharuWidgetProvider.owns\(this,id\)\|\|\(!existing && !consent.isChecked\(\)\)\)return/);
for(const theme of ["system","light","dark"]){
 const icon=readFileSync(resolve(root,"native/widgets/drawable/byeolharu_widget_theme_"+theme+".xml"),"utf8");
 assert.match(icon,/android:width="22dp" android:height="22dp"/);
}
console.log("V11 settings selection, synthetic preview and consent source contracts OK (not a device test)");


// V11 icon preference: old instances default to visible; per-ID storage,
// adapter identity, explicit recycled row visibility and draft-only preview.
assert.match(widget,/static boolean showHabitIcons\(Context c,int id\) \{ return options\(c\).getBoolean\(id\+":showIcons",true\); \}/);
assert.match(widget,/\.putBoolean\(id\+":showIcons",showIcons\)\.commit\(\)/);
assert.match(widget,/new String\[\]\{":consent",":filter",":hide",":completionDisplay",":theme",":showIcons"\}/);
assert.match(render,/boolean showIcons=showHabitIcons\(c,id\)/);
assert.match(render,/putExtra\("showIcons",showIcons\)/);
assert.match(render,/\(showIcons\?"icons":"text"\)/);
assert.match(widgetService,/getBooleanExtra\("showIcons",ByeolharuWidgetProvider.showHabitIcons\(c,id\)\)/);
assert.match(widgetService,/setViewVisibility\(R.id.widget_icon,showIcons\?View.VISIBLE:View.GONE\)/);
assert.match(widgetService,/setTextViewText\(R.id.widget_icon,showIcons\?row.optString\("icon"\):""\)/);
assert.match(configActivity,/section\(root,"습관 표시"\)/);
assert.match(configActivity,/section\(root,"완료한 습관"\)/);
assert.match(configActivity,/choices\(root,new String\[\]\{"기존 순서","아래로 이동","숨기기"\},completionMode.ordinal\(\),null,\s*i->\{completionMode=ByeolharuWidgetCompletionDisplay.Mode.values\(\)\[i\];refreshPreview\(\);\}\)/);
assert.doesNotMatch(configActivity,/hide=displaySwitch/);
assert.match(configActivity,/out.putString\("completionDisplay",completionMode.value\)/);
assert.match(configActivity,/saved.containsKey\("completionDisplay"\)\|\|saved.containsKey\("hide"\)/);
assert.match(configActivity,/completionMode=ByeolharuWidgetProvider.completionDisplay\(this,id\)/);
assert.match(configActivity,/showIcons=displaySwitch\("습관 아이콘 표시",saved==null\?ByeolharuWidgetProvider.showHabitIcons\(this,id\):saved.getBoolean\("showIcons",true\)\)/);
assert.match(widget,/prefs.getString\(id\+":completionDisplay",null\)/);
assert.match(widget,/prefs.contains\(id\+":consent"\)\|\|prefs.contains\(id\+":hide"\),prefs.getBoolean\(id\+":hide",false\)/);
assert.match(widget,/putString\(id\+":completionDisplay",completionMode.value\)\.remove\(id\+":hide"\)/);
assert.match(widget,/ByeolharuWidgetCompletionDisplay.apply\(filteredRows\(c,id,data\),completionDisplay\(c,id\),\s*row->row.optBoolean\("completed"\)\)/);
assert.match(render,/List<JSONObject> all=filteredRows\(c,id,data\)/);
assert.match(render,/done\+"\/"\+all.size\(\)/);
assert.match(render,/\+"\/"\+completionMode.value\)\)/);
assert.match(widgetService,/rows=ByeolharuWidgetProvider.visibleRows\(c,id,ByeolharuWidgetProvider.read\(c\)\)/);
assert.match(widget,/for\(JSONObject row:visibleRows\(c,id,read\(c\)\)\)\s*if\(key.equals\(row.optString\("actionKey"\)\)\)return true/);
assert.match(patcher,/"ByeolharuWidgetCompletionDisplay"/);
assert.match(configActivity,/displayOptions.addView\(showIcons\)/);
assert.match(configActivity,/out.putBoolean\("showIcons",showIcons.isChecked\(\)\)/);
assert.match(configActivity,/showIcons.setOnCheckedChangeListener\(\(b,checked\)->refreshPreview\(\)\)/);
assert.match(configActivity,/saveOptions\(this,id,consent.isChecked\(\),FILTERS\[filterIndex\],completionMode,THEMES\[themeIndex\],showIcons.isChecked\(\)\)/);
assert.match(samplePreview,/if\(showIcons.isChecked\(\)\)\{\s*TextView habitIcon=previewText\(sample.icon/);
assert.match(samplePreview,/TextView name=previewText\(sample.title/);
assert.match(samplePreview,/header.addView\(home,new LinearLayout.LayoutParams\(dp\(32\),dp\(36\)\)\)/);
assert.match(samplePreview,/row.addView\(icon,new LinearLayout.LayoutParams\(dp\(22\),dp\(22\)\)\)/);
assert.doesNotMatch(samplePreview,/prefs\.edit|\.commit\(/);
for(const kind of ["row","row_action"]){
 const xml=readFileSync(resolve(root,"native/widgets/layout/byeolharu_widget_"+kind+".xml"),"utf8");
 assert.match(xml,/widget_icon" android:layout_width="20dp"/);
 assert.match(xml,/widget_title" android:layout_width="0dp"[^>]*android:layout_weight="1" android:layout_marginStart="3dp"/);
}
console.log("V11 icon preference, adapter refresh, draft and preview source contracts OK (not a launcher test)");


// Cold runtime capability experiment: synthetic marker only. No production
// activation, background record writes, auth copies or new permissions.
const probeJava=readFileSync(resolve(root,"native/widgets/ByeolharuWidgetRuntimeProbe.java.template"),"utf8");
const probeHtml=readFileSync(resolve(root,"native/widgets/widget-runtime-probe.html"),"utf8");
const probeSeed=readFileSync(resolve(root,"packaged-guest/widget-runtime-probe.ts"),"utf8");
const guestMain=readFileSync(resolve(root,"packaged-guest/main.tsx"),"utf8");
assert.match(patcher,/"ByeolharuWidgetRuntimeProbe"/);
assert.match(patcher,/copyFileSync\(join\(widgetNative, "widget-runtime-probe.html"\)/);
assert.match(guestMain,/const widgetDirectPractice = isAndroid && process.env.NEXT_PUBLIC_ANDROID_WIDGET_DIRECT_PRACTICE === "true"/);
assert.match(guestMain,/if \(debugWidgetProbe\) void seedWidgetRuntimeProbe\(window.location.origin\)/);
assert.match(settingsJava,/static boolean hasWidgetActivity\(\)/);
assert.match(widget,/if\(ByeolharuDeviceSettingsPlugin.dispatchWidgetPractice\(payload\)\) \{[\s\S]*?tryCold\(c,request,false\)/);
assert.match(widget,/request.cold=true;request.claimed=true;[\s\S]*?ByeolharuWidgetColdPractice.start/);
assert.match(probeJava,/!ByeolharuWidgetProvider.debuggable\(context\)/);
assert.match(probeJava,/setBlockNetworkLoads\(true\)/);
assert.match(probeJava,/setAllowFileAccess\(false\)/);
assert.match(probeJava,/setAllowContentAccess\(false\)/);
assert.match(probeJava,/loadDataWithBaseURL\(ORIGIN,html/);
assert.match(probeJava,/Math.min\(6000L,deadline-System.currentTimeMillis\(\)-300L\)/);
assert.match(probeJava,/handler.removeCallbacks\(timeout\);handler.removeCallbacks\(poll\)/);
assert.match(probeJava,/old.destroy\(\)/);
assert.doesNotMatch(probeJava,/addJavascriptInterface|startActivity\(|startService\(|publishWidgetSummary|applyWidgetPractice/);
assert.match(probeHtml,/connect-src 'none'/);
assert.match(probeHtml,/transaction\("markers", "readonly"\)/);
assert.match(probeHtml,/request.transaction.abort\(\)/);
assert.doesNotMatch(probeHtml,/localStorage|sessionStorage|byeolharu-v2|supabase|\.put\(|\.delete\(/);
assert.doesNotMatch(probeSeed,/localStorage|sessionStorage|byeolharu-v2|supabase/);
console.log("Cold runtime synthetic storage probe source contracts OK (not an Android runtime test)");


// Cold direct practice uses the compiled capability; one request-scoped boolean bridge,
// existing transaction, no network, no auth/record data passed to native.
const coldJava=readFileSync(resolve(root,"native/widgets/ByeolharuWidgetColdPractice.java.template"),"utf8");
const coldTs=readFileSync(resolve(root,"packaged-guest/widget-cold-practice.ts"),"utf8");
const coldBuild=readFileSync(resolve(root,"scripts/build-packaged-guest.mjs"),"utf8");
assert.match(patcher,/"ByeolharuWidgetColdPractice"/);
assert.match(java,/ByeolharuWidgetColdPractice.activityStarted\(\)/);
assert.match(java,/super\.onDestroy\(\);\s*ByeolharuWidgetColdPractice\.activityStopped\(widgetBridgeLease\)/);
assert.match(widget,/static synchronized boolean coldAllowed/);
assert.match(widget,/request.claimed && request.cold && request.requestId.equals\(requestId\)/);
assert.match(widget,/ByeolharuWidgetColdPractice.detachedPracticeAllowed\(\)/);
assert.match(java,/activityVisible\(widgetBridgeLease\);\s*super.onStart\(\)/);
assert.match(java,/super.onStop\(\);\s*ByeolharuWidgetColdPractice.activityHidden\(widgetBridgeLease\)/);
assert.match(widget,/currentKey\(c,request.widget,request.key\)/);
assert.match(widget,/if\("saved".equals\(status\)\)/);
assert.match(coldJava,/!ByeolharuWidgetProvider.directPracticeEnabled\(c\)/);
assert.match(coldJava,/setBlockNetworkLoads\(true\)/);
assert.match(coldJava,/setAllowFileAccess\(false\)/);
assert.match(coldJava,/setAllowContentAccess\(false\)/);
assert.match(coldJava,/public\/widget-cold-runtime.js/);
assert.equal((coldJava.match(/@JavascriptInterface/g)||[]).length,1);
assert.match(coldJava,/@JavascriptInterface public boolean allowed\(\)/);
assert.match(coldJava,/removeJavascriptInterface\("ByeolharuColdGate"\);old.destroy\(\)/);
assert.doesNotMatch(coldJava,/startActivity\(|startService\(/);
assert.match(coldBuild,/if \(widgetDirectPractice\) \{\s*await build/);
assert.match(coldTs,/repo.applyWidgetPractice\(command, allowed\)/);
assert.doesNotMatch(coldTs,/repo\.initialize\(|repo\.ensureDay\(|supabase\(|fetch\(/);
// STEP 4B-2: one prepare/result poll, no additional JavascriptInterface.
const coldReminder=readFileSync(resolve(root,"native/widgets/ByeolharuColdReminder.java.template"),"utf8");
const coldTransport=readFileSync(resolve(root,"packaged-guest/cold-reminder-transport.ts"),"utf8");
assert.match(patcher,/"ByeolharuColdReminder", "ByeolharuColdReminderKey"/);
const bridgeLease=readFileSync(resolve(root,"native/widgets/ByeolharuWidgetBridgeLease.java.template"),"utf8");
assert.match(patcher,/"ByeolharuWidgetBridgeLease"/);
assert.match(java,/widgetBridgeLease=ByeolharuWidgetColdPractice\.activityStarted\(\);[\s\S]*super\.onCreate\(state\);[\s\S]*bridge\.execute\(\(\)->ByeolharuWidgetColdPractice\.workerCaptured\(lease,Thread\.currentThread\(\)\)\)/);
assert.match(bridgeLease,/synchronized Lease started\(\)/);
assert.match(bridgeLease,/worker!=Thread\.currentThread\(\)\|\|!worker\.isAlive\(\)/);
assert.match(bridgeLease,/lease\.destroyed&&!lease\.ambiguous&&lease\.worker!=null&&!lease\.worker\.isAlive\(\)/);
assert.match(bridgeLease,/lease\.worker==null\|\|lease\.ambiguous\)return WORKER_UNKNOWN/);
assert.match(bridgeLease,/if\(!outstanding\.isEmpty\(\)\)return WORKER_DRAINING/);
assert.match(coldJava,/ByeolharuWidgetBridgeLease\.NEW_PROCESS\.equals\(state\)\|\|ByeolharuWidgetBridgeLease\.DRAINED_PROCESS\.equals\(state\)/);
// The renderer serializes Dates before WebView's V8 bridge converts them;
// Android unwraps the JSON string without weakening canonical time checks.
assert.match(coldJava,/evaluateJavascript\("JSON\.stringify\(\{result:window\.__byeolharuColdResult\|\|null,prepare:window\.__byeolharuColdPrepare\|\|null\}\)"/);
assert.match(coldJava,/Object parsed=new JSONTokener\(value\)\.nextValue\(\);\s*if\(!\(parsed instanceof String\)\)\{finish\(null\);return;\}\s*JSONObject message=new JSONObject\(\(String\)parsed\);/);
assert.match(coldJava,/boolean alarmCheck=saved/);
assert.match(coldJava,/else if\(saved\) \{alarmDiagnostic="missing-decision";Log\.i\(TAG,"cold-alarm apply=missing-decision"\)/);
assert.doesNotMatch(bridgeLease+coldJava,/\.join\(|Thread\.sleep\(|getAllStackTraces\(|getDeclaredField\(/);
assert.match(coldJava,/if\(prepare!=null&&!prepareSeen\)/);
assert.match(coldJava,/if\(mayWaitForWorker\(reminderProcessState\(\),now,prepareWaitUntil,reminderElapsedDeadline\)\)\{\s*handler.postDelayed\(poll,100L\);return;\s*\}\s*prepareSeen=true/);
assert.match(coldJava,/if\(prepareWaitUntil==0L\)prepareWaitUntil=now\+1000L/);
assert.match(coldJava,/WORKER_DRAINING\.equals\(state\) &&\s*now<waitUntil && deadline-now>750L/);
assert.match(coldReminder,/inventoryKeys\(storage.getSavedNotificationIds\(\),target.id,target.completed\)/);
assert.match(coldReminder,/if\(!completed\)return keys/);
assert.match(coldReminder,/if\(target.completed\) \{\s*if\(visible.contains\(target.id\)\)q.visible.add\(target.id\);\s*\} else q.visible.addAll\(visible\)/);
assert.match(coldJava,/completeCold\(context,requestId,result,alarmDiagnostic\)/);
assert.match(widget,/debuggable\(c\)&&alarmDiagnostic!=null&&alarmDiagnostic.matches/);
assert.match(coldJava,/JSONObject\.quote\(json\)/);
assert.match(coldJava,/"saved"\.equals\(result\.optString\("status"\)\)/);
assert.match(coldTs,/saved = true;[\s\S]*decideCommittedColdReminder/);
assert.match(coldTransport,/await freshSnapshot\(\)/);
assert.match(coldReminder,/ByeolharuWidgetProvider\.directPracticeEnabled\(context\)/);
assert.match(coldReminder,/ByeolharuWidgetColdPractice\.reminderProcessExclusive\(\)/);
assert.match(coldReminder,/getSavedNotificationAsJSObject\(key\)/);
assert.match(coldReminder,/id\(raw\)!=k/);
assert.match(coldReminder,/prepared\.same\(current\)/);
assert.match(coldReminder,/!firstWallMinute\(time,t\.zone\)/);
assert.match(coldReminder,/if\(!current\.token\)return result\("token-missing",true\)/);
assert.match(coldReminder,/!readyToMutate\(current,n\)\|\|!tokenExists\(target\.id\)/);
assert.match(coldReminder,/after\.rows\.containsKey\(target\.id\)\|\|\s*after\.token\|\|after\.visible\.contains\(target\.id\)\|\|!current\.sameExceptTarget\(after,target\.id\)/);
assert.match(coldReminder,/manager\.schedule\(call,Collections\.singletonList\(n\)\)/);
assert.match(coldReminder,/manager\.cancel\(call\)/);
assert.match(coldReminder,/PendingIntent\.FLAG_NO_CREATE/);
assert.doesNotMatch(coldReminder,/@JavascriptInterface|\.setExact\(|\.setAndAllowWhileIdle\(|\.getSharedPreferences\(|cancelAll\(|startActivity\(/);
assert.match(coldReminder,/call\.rejected\|\|ids==null[\s\S]*storage\.appendNotifications/);
assert.match(widget,/saved-alarm-check/);
assert.match(widget,/saved-refresh-alarm-check/);
console.log("Guarded cold practice source contracts OK (not an Android runtime test)");


// V12 row-wide practice, explicit home, legacy navigation invalidation.
assert.match(widget,/if\(intent.hasExtra\("detailKey"\)\)return/);
assert.doesNotMatch(widget,/openDetail\(|takeDetail\(|startActivity\(/);
assert.doesNotMatch(settingsJava,/takeWidgetDetail/);
assert.doesNotMatch(guestMain,/pendingWidgetDetail|resolveWidgetDetailKey|source:"widget"/);
assert.match(widget,/PendingIntent openApp=PendingIntent.getActivity\(c,8102,open,PendingIntent.FLAG_UPDATE_CURRENT\|PendingIntent.FLAG_IMMUTABLE\)/);
assert.match(widget,/setOnClickPendingIntent\(R.id.widget_home,openApp\)/);
assert.doesNotMatch(widget,/setOnClickPendingIntent\(R.id.widget_(root|header|label|count|empty|private|unavailable),/);
assert.match(widget,/getBooleanExtra\("editInApp",false\)/);
assert.match(widget,/configured\(c,id\)&&key==null/);
assert.match(widget,/세부 기록은 앱에서 수정할 수 있어요/);
for(const id of ["row","icon","title","check"])
  assert.ok(widgetService.includes("setOnClickFillInIntent(R.id.widget_"+id+",tap)"));
assert.match(widgetService,/Intent tap=actionable\?new Intent\(\).putExtra\("actionKey",key\):new Intent\(\).putExtra\("editInApp",true\)/);
assert.match(widgetService,/getViewTypeCount\(\)\{return 4;\}/);
assert.match(widgetService,/OPTION_APPWIDGET_MIN_HEIGHT/);
assert.match(widgetService,/sparseRows\(height,rows.size\(\)\)/);
assert.match(widget,/\/v12\//);
const sparseExpr=widget.match(/static boolean sparseRows\([^)]*\) \{\s*return ([^;]+);/)?.[1];
assert.ok(sparseExpr);
for(const [minHeight,count,expected] of [[0,1,false],[110,1,false],[119,1,false],[120,1,true],[179,2,false],[180,2,true],[500,2,true],[500,3,false],[500,0,false]])
  assert.equal(runInNewContext(sparseExpr,{minHeight,count}),expected);
for(const theme of ["light","dark"]){
  const xml=readFileSync(resolve(root,"native/widgets/layout/byeolharu_widget_"+theme+".xml"),"utf8");
  assert.match(xml,/widget_home" android:layout_width="44dp" android:layout_height="48dp"/);
  assert.match(xml,/android:contentDescription="별하루 앱 열기"/);
  const load=xml.match(/<Button\b[^>]*android:id="@\+id\/widget_load"[^>]*>/)?.[0];
  assert.ok(load);
  assert.match(load,/android:visibility="gone"/);
  assert.match(load,/android:minHeight="44dp"/);
  assert.match(load,/android:text="습관 불러오기&#10;앱 열기"/);
  assert.match(load,/android:background="@drawable\/byeolharu_widget_load_bg"/);
  const home=readFileSync(resolve(root,"native/widgets/drawable/byeolharu_widget_home_"+theme+".xml"),"utf8");
  assert.match(home,/android:width="22dp" android:height="22dp"/);
}
for(const kind of ["row","row_action"]){
  const normal=readFileSync(resolve(root,"native/widgets/layout/byeolharu_widget_"+kind+".xml"),"utf8");
  const sparse=readFileSync(resolve(root,"native/widgets/layout/byeolharu_widget_"+kind+"_sparse.xml"),"utf8");
  assert.equal(sparse,normal.replace('android:minHeight="48dp"','android:minHeight="60dp"'));
  assert.match(normal,/android:id="@\+id\/widget_row"/);
}
// Settings samples deliberately do not depend on the live list's sparse-row rule.
console.log("V12 quick practice, home and sparse row source contracts OK (not a launcher test)");


// V12.1: opaque native Switch tracks, not a position-only visual distinction.
// Preserve the original checked semantics and draft/apply paths.
assert.match(configActivity,/control.setTrackDrawable\(getDrawable\(night\?R.drawable.byeolharu_widget_switch_track_dark:R.drawable.byeolharu_widget_switch_track_light\)\)/);
assert.match(configActivity,/control.setTrackTintList\(null\)/);
assert.match(configActivity,/control.setSplitTrack\(false\)/);
assert.match(configActivity,/control.setSwitchMinWidth\(dp\(40\)\)/);
assert.match(configActivity,/control.setThumbDrawable\(getDrawable\(R.drawable.byeolharu_widget_switch_thumb\)\)/);
assert.match(configActivity,/control.setThumbTintList\(null\)/);
assert.match(configActivity,/control.setShowText\(false\)/);
assert.match(configActivity,/control.setMinHeight\(dp\(48\)\)/);
assert.doesNotMatch(configActivity,/테스트 버전: 앱이 백그라운드/);
assert.match(configActivity,/if\(!ByeolharuWidgetProvider.directPracticeEnabled\(this\)\)\{\s*space\(privacy,4\);privacy.addView\(text\("기록은 앱에서 할 수 있어요."/);
assert.match(configActivity,/습관 이름과 완료 상태가 홈 화면에 표시됩니다\./);
for(const [theme,on,off] of [["dark","#9180B8","#50576A"],["light","#78639F","#C8BFB3"]]){
  const xml=readFileSync(resolve(root,"native/widgets/drawable/byeolharu_widget_switch_track_"+theme+".xml"),"utf8");
  assert.match(xml,/android:state_checked="true"/);
  const colors=[...xml.matchAll(/<solid android:color="([^"]+)"/g)].map(x=>x[1]);
  assert.deepEqual(colors,[on,off]);
  assert.equal((xml.match(/android:width="40dp" android:height="24dp"/g)||[]).length,2);
  assert.equal((xml.match(/android:left="2dp" android:top="0dp" android:right="2dp" android:bottom="0dp"/g)||[]).length,2);
}
console.log("V12.1 switch contrast and capability notice source contracts OK (not a device test)");


// V12.2: own both drawables; assert the nominal geometry and mirrored
// endpoint margins. OEM runtime measurement still needs a device check.
const compactThumb=readFileSync(resolve(root,"native/widgets/drawable/byeolharu_widget_switch_thumb.xml"),"utf8");
assert.match(compactThumb,/<item android:width="18dp" android:height="18dp" android:gravity="center">/);
assert.match(compactThumb,/android:shape="oval"/);
assert.match(compactThumb,/android:color="#FFFFFF"/);
assert.doesNotMatch(compactThumb,/<padding\b|<inset\b/);
const trackWidth=40, trackHeight=24, thumbSize=18, side=2;
const measuredWidth=Math.max(trackWidth,2*thumbSize+2*side);
const travel=measuredWidth-thumbSize-2*side;
assert.equal(measuredWidth,40);
assert.equal(travel,18);
assert.equal(measuredWidth-(side+travel+thumbSize),side);
assert.equal((trackHeight-thumbSize)/2,3);
console.log("V12.2 compact symmetric switch geometry source contracts OK (not a device test)");

const updateJava = readFileSync(resolve(root, "native/ByeolharuAppUpdatePlugin.java.template"), "utf8");
assert.match(patcher, /registerPlugin\(ByeolharuAppUpdatePlugin\.class\)/);
assert.match(patcher, /com\.google\.android\.play:app-update:2\.1\.0/);
assert.match(updateJava, /AppUpdateType\.FLEXIBLE/);
assert.match(updateJava, /"com\.android\.vending"\.equals\(installer\)/);
assert.match(updateJava, /version > installedVersion/);
assert.match(updateJava, /manager\.unregisterListener\(listener\)/);
assert.doesNotMatch(updateJava, /AppUpdateType\.IMMEDIATE/);

// Offline day maintenance reuses bounded local authority, not widget cache data.
const maintenance=readFileSync(resolve(root,"native/widgets/ByeolharuOfflineMaintenance.java.template"),"utf8");
const maintenanceAlarms=readFileSync(resolve(root,"native/widgets/ByeolharuMaintenanceReminders.java.template"),"utf8");
assert.match(patcher,/android:name="\.ByeolharuOfflineMaintenance" android:exported="false" android:directBootAware="false"/);
for (const action of ["BOOT_COMPLETED","MY_PACKAGE_REPLACED","TIME_SET","TIMEZONE_CHANGED"]) assert.ok(patcher.includes("android.intent.action."+action));
assert.match(maintenance,/u!=null&&u.isUserUnlocked\(\)/);
assert.match(maintenance,/AlarmManager.RTC_WAKEUP/);
assert.doesNotMatch(maintenance,/setExact|requestPermissions|startService|startForegroundService/);
assert.match(maintenance,/public\/offline-maintenance-runtime.js/);
assert.match(maintenance,/setBlockNetworkLoads\(true\)/);
assert.match(maintenance,/setAllowFileAccess\(false\)/);
assert.match(maintenance,/setAllowContentAccess\(false\)/);
assert.match(maintenance,/connect-src 'none'/);
assert.match(maintenance,/elapsed<elapsedDeadline/);
assert.match(maintenance,/reminderProcessExclusive\(\)/);
assert.match(maintenance,/!ByeolharuWidgetProvider.practicePending\(\)/);
assert.match(widget,/ByeolharuOfflineMaintenance.running\(\)/);
assert.match(java,/ByeolharuOfflineMaintenance.activityStarted\(\)/);
assert.match(maintenance,/broadcast.finish\(\)/);
assert.match(maintenanceAlarms,/MAX_PLAN=48/);
assert.match(maintenanceAlarms,/ByeolharuColdReminder.maintenanceNotification/);
assert.match(maintenanceAlarms,/foreign\/corrupt collision/);
assert.match(maintenanceAlarms,/manager.currentlyVisibleIds\(\).contains\(id\)/);
assert.doesNotMatch(maintenanceAlarms,/cancelAll\(|dismissVisibleNotification\(id\)|@JavascriptInterface/);
console.log("Offline maintenance manifest, exclusive lease, bounded offline runtime and alarm source contracts OK (not an Android device test)");

// OF-04: the only network-capable worker is explicitly build-gated,
// fixed, bounded JobService. This is source checking, not OS execution.
const background=readFileSync(resolve(root,"native/widgets/ByeolharuBackgroundSync.java.template"),"utf8");
assert.match(background,/extends JobService/);
assert.match(background,/if\(sdk<28\)return false;/);
assert.match(background,/__BACKGROUND_RELEASE_ENABLED__/);
assert.match(patcher,/\.replaceAll\("__BACKGROUND_RELEASE_ENABLED__", String\(backgroundMode === "release-enabled"\)\)/);
assert.match(background,/"app\.byeolharu\.android"\.equals\(packageName\)&&releaseEnabled/);
assert.match(background,/FLAG_DEBUGGABLE/);
assert.match(background,/setPersisted\(true\)/);
assert.match(background,/setRequiredNetworkType\(JobInfo.NETWORK_TYPE_ANY\)/);
assert.match(background,/setRequiresBatteryNotLow\(true\)/);
assert.match(background,/setBackoffCriteria\(BACKOFF,JobInfo.BACKOFF_POLICY_EXPONENTIAL\)/);
assert.match(background,/NET_CAPABILITY_VALIDATED/);
assert.match(background,/network.equals\(params.getNetwork\(\)\)/);
assert.match(background,/reminderProcessExclusive\(\)/);
assert.match(background,/if\(ByeolharuWidgetProvider.practicePending\(\)\)return "widget-active";/);
assert.match(background,/if\(ByeolharuOfflineMaintenance.running\(\)\)return "maintenance-active";/);
assert.match(background,/SystemClock.elapsedRealtime\(\)<elapsedDeadline/);
assert.match(background,/public\/background-backup-runtime.js/);
assert.match(background,/default-src 'none'; connect-src/);
assert.match(background,/shouldInterceptRequest/);
assert.match(background,/handler.cancel\(\)/);
assert.match(background,/onStopJob\(JobParameters params\)/);
assert.match(background,/finished=true;[\s\S]*?old.destroy\(\)/);
assert.match(java,/ByeolharuBackgroundSync.preempt\(\)/);
assert.match(maintenance,/ByeolharuBackgroundSync.preempt\(\)/);
assert.match(patcher,/if \(backgroundMode !== "disabled"\) \{[\s\S]*?android:name="\.ByeolharuBackgroundSync"[\s\S]*?android:permission="android.permission.BIND_JOB_SERVICE"/);
assert.equal([...background.matchAll(/@JavascriptInterface/g)].length,2);
console.log("Build-gated background job source, lifecycle/egress boundaries and fixed native lease bridge OK (not an Android device test)");
// OF-04A review: native acceptance means a real existing or newly scheduled
// job. Maintenance recovers missing handoffs but not from a projection-only
// refresh of unchanged work; a failed schedule gets the bounded local retry.
assert.match(background,/if\(active!=null\|\|scheduler.getPendingJob\(ID\)!=null\)return true;/);
assert.match(background,/boolean accepted=scheduler.schedule\(job\)==JobScheduler.RESULT_SUCCESS;[\s\S]*?return accepted;/);
assert.match(background,/if\(!accepted&&pending\)ByeolharuOfflineMaintenance.retryBackupHandoff\(c\)/);
assert.match(maintenance,/putExtra\("projectionOnly",projectionOnly\)/);
assert.match(maintenance,/getBooleanExtra\("projectionOnly",false\)/);
assert.match(maintenance,/!projectionOnly\|\|result.optBoolean\("backupNewWork",false\)/);
assert.match(maintenance,/backupOk=ByeolharuBackgroundSync.ensureHint\(context,true\)/);
assert.match(maintenance,/ready&&alarmOk&&backupOk\?next:System.currentTimeMillis\(\)\+RETRY/);
console.log("Background scheduling acceptance, handoff recovery and projection-only loop guards OK (source contracts, not OS execution)");

// OF-04B evidence is closed-enum, local-only and does not consume the
// persisted OS job if the device is temporarily locked at dispatch.
assert.match(background,/if\(params.getJobId\(\)!=ID\|\|!enabled\(this\)\)return false;/);
assert.match(background,/if\(!unlocked\(owner\(\)\)\)return "locked";/);
assert.match(background,/void open\(\)\{\s*if\(stopIfBlocked\(\)\)return;/);
assert.match(background,/finish\("retry",true,true,reason,-1\)/);
assert.match(background,/validReport\(result,reason,\(Integer\)count\)/);
assert.doesNotMatch(background,/Log\.[a-z]\([^;]*(?:getUrl\(|getData\(|getMessage\(|report.toString\()/);
console.log("Background acceptance result protocol and temporary lock retry guards OK (source contracts only)");
