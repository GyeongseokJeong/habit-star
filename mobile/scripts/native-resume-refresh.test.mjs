import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createResumeDispatcher } from "../notifications/native-resume-refresh.js";

test("native + visibility events within the debounce window refresh only once", () => {
  let time=1000, calls=0;
  const resume=createResumeDispatcher(()=>{calls+=1;},{clock:()=>time,minGapMs:800});
  assert.equal(resume(),true);
  time=1100;
  assert.equal(resume(),false);
  time=1799;
  assert.equal(resume(),false);
  time=1800;
  assert.equal(resume(),true);
  assert.equal(calls,2);
});
test("invalid clocks and configuration cannot spam refresh events", () => {
  let calls=0;
  const resume=createResumeDispatcher(()=>{calls+=1;},{clock:()=>NaN});
  assert.equal(resume(),false);
  assert.equal(calls,0);
  assert.throws(()=>createResumeDispatcher(null));
  assert.throws(()=>createResumeDispatcher(()=>{}, {minGapMs:-1}));
});
test("native package refreshes real repository snapshot before scheduling", () => {
  const root=resolve(import.meta.dirname,"../..");
  const entry=readFileSync(resolve(root,"mobile/packaged-guest/main.tsx"),"utf8");
  const store=readFileSync(resolve(root,"lib/habits/use-habit-app.ts"),"utf8");
  assert.match(entry,/App\.addListener\("appStateChange"/);
  assert.match(entry,/window\.dispatchEvent\(new Event\("byeolharu:native-resume"\)\)/);
  assert.match(store,/window\.addEventListener\("byeolharu:native-resume", nativeResume\)/);
  assert.match(store,/window\.removeEventListener\("byeolharu:native-resume", nativeResume\)/);
  assert.match(store,/document\.addEventListener\("visibilitychange", visibleOnce\)/);
  assert.match(store,/if \(now - lastForegroundTick < 800\) return/);
  assert.match(store,/await r\.ensureDay\(\(\) => repo\.current === r && !disposed &&[\s\S]*?await refresh\(r\)/);
  assert.match(entry,/if \(snapshot\.current\) \{/, "already-loaded member or guest snapshot must reconcile after preference restoration");
  assert.doesNotMatch(entry,/setInterval\(/);
  assert.match(entry,/window\.dispatchEvent\(new Event\("byeolharu:native-pause"\)\)/);
  assert.match(entry,/window\.dispatchEvent\(new Event\("byeolharu:native-active"\)\)/);
  assert.match(store,/window\.addEventListener\("byeolharu:native-pause", nativePause\)/);
  assert.match(store,/window\.addEventListener\("byeolharu:native-active", nativeActive\)/);
});


test("resume permission reads never schedule a cached pre-resume snapshot", () => {
  const root=resolve(import.meta.dirname,"../..");
  const entry=readFileSync(resolve(root,"mobile/packaged-guest/main.tsx"),"utf8");
  const permission=entry.slice(entry.indexOf("const refreshPermission ="),entry.indexOf("useEffect(() =>",entry.indexOf("const refreshPermission =")));
  assert.match(permission,/async \(reconcileSnapshot = true\)/);
  assert.match(permission,/const result = await onCheckPermissions\(\)/);
  assert.match(permission,/if \(reconcileSnapshot && mounted\.current && result\.permissionState === "granted" && snapshot\.current\)/);
  const resume=entry.slice(entry.indexOf("const emit = createResumeDispatcher"),entry.indexOf("const onWrapupChange"));
  assert.equal((resume.match(/emit\(\);\s*void refreshPermission\(false\);/g)||[]).length,2);
  assert.doesNotMatch(resume,/refreshPermission\(\)|schedule\(/);
  assert.match(entry,/if \(currentOnly && \(snapshot.current !== next \|\|\s*currentScope !== reminderIdentityKey\(identityRef.current\)\)\) return/);
  assert.match(entry,/void schedule\(enabledRef.current, next, true\)/);
  // Explicit setting edits retain their original awaited scheduling path.
  assert.match(entry,/const committed = snapshot\.current;\s*await schedule\(next, committed, true\)/);
  assert.match(entry,/if \(snapshot\.current !== committed\) void schedule\(next, snapshot\.current, true\)/);
});
