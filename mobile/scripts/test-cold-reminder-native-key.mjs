/** Cross-language identity vectors in a real JVM (JDK 21 in Android CI).
 * No Android mocks, no claim of OS delivery. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { recordDayKey } from "../../lib/habits/record-day.js";
import { buildScopedReminderPlan, diffScopedNotifications } from "../notifications/scoped-reminder-runtime.js";
const root=mkdtempSync(join(tmpdir(),"cold-reminder-key-"));
try {
  const policy=readFileSync(new URL("../native/widgets/ByeolharuColdReminderKey.java.template",import.meta.url),"utf8")
    .replaceAll("__PACKAGE__","coldreminder");
  const vectors=[];
  for(const scope of ["guest","member:02db6620-233a-4f39-ba51-923561137db6"])
    for(const timeZone of ["Asia/Seoul","America/New_York"])
      for(const [habitId,title] of [["reading","독서 ✦"],["habit-🪐","하루 🌟 기록"]])
        for(const exact of [false,true]) {
          const day="2026-11-27",now=new Date("2026-11-27T12:00:00Z");
          // NY is 07:00; Seoul is 21:00; use 23:00 for both.
          const scheduledTime="23:00";
          const plan=buildScopedReminderPlan({day,timeZone,habits:[{id:habitId,title,alarmEnabled:true,scheduledTime,completed:false}]},
            {scope,now,daysAhead:1});
          const n=diffScopedNotifications([],plan,{exact}).schedule[0];
          const args=[scope,habitId,day,title,scheduledTime].map(s=>JSON.stringify(s));
          vectors.push(`check(${args.join(",")},${n.schedule.at.getTime()}L,${exact},${n.id},${JSON.stringify(n.extra.fingerprint)});`);
        }
  for (const scope of ["guest","member:02db6620-233a-4f39-ba51-923561137db6"])
    for (const exact of [false,true]) {
      const day="2026-11-27", now=new Date("2026-11-27T00:00:00Z"), timeZone="Asia/Seoul";
      const plan=buildScopedReminderPlan({day,timeZone,habits:[
        {id:"reading",title:"독서",timeGroup:"morning",alarmEnabled:true,scheduledTime:"08:00",completed:false},
        {id:"walk",title:"산책",timeGroup:"morning",alarmEnabled:true,scheduledTime:"08:30",completed:false}
      ]},{scope,now,daysAhead:1,habitOptIn:false,wrapupSettings:{morning:{enabled:true,time:"10:30"}}});
      const n=diffScopedNotifications([],plan,{exact}).schedule[0];
      if(n.extra.category!=="wrapup"||n.extra.remainingCount!==2)throw Error("Missing wrap-up identity fixture");
      const args=[scope,n.extra.habitId,day,"아침 마무리","10:30"].map(s=>JSON.stringify(s));
      vectors.push(`checkWrapup(${args.join(",")},${n.schedule.at.getTime()}L,${exact},${n.id},${JSON.stringify(n.extra.fingerprint)},2);`);
    }
  for (const [zone,instant,day] of [
    ["Asia/Seoul","2026-12-01T00:00:00+09:00","2026-11-30"],
    ["Asia/Seoul","2026-12-01T04:59:59.999+09:00","2026-11-30"],
    ["Asia/Seoul","2026-12-01T05:00:00+09:00","2026-12-01"],
    ["Asia/Seoul","2027-01-01T01:00:00+09:00","2026-12-31"],
    ["America/New_York","2026-03-08T04:59:59-04:00","2026-03-07"],
    ["America/New_York","2026-03-08T05:00:00-04:00","2026-03-08"],
    ["America/New_York","2026-11-01T01:30:00-04:00","2026-10-31"],
    ["America/New_York","2026-11-01T01:30:00-05:00","2026-10-31"],
    ["America/New_York","2026-11-01T05:00:00-05:00","2026-11-01"]
  ]) {
    const at=new Date(instant);
    if(recordDayKey(at,zone)!==day)throw Error("JS record-day mismatch");
    vectors.push(`checkDay(${at.getTime()}L,${JSON.stringify(zone)},${JSON.stringify(day)});`);
  }
  writeFileSync(join(root,"ByeolharuColdReminderKey.java"),policy);
  writeFileSync(join(root,"Vectors.java"),`package coldreminder;
public final class Vectors {
  static void check(String scope,String habit,String day,String title,String local,long at,boolean exact,int id,String fp){
    if(ByeolharuColdReminderKey.id(scope,habit,day)!=id ||
      !ByeolharuColdReminderKey.fingerprint(scope,habit,day,title,local,at,exact).equals(fp) ||
      !ByeolharuColdReminderKey.fingerprint(scope,habit,day,title,local,at,exact,false)
        .equals(fp.replace(":star-icon-v1","")))
      throw new AssertionError("Cold reminder native identity mismatch");
  }
  static void checkWrapup(String scope,String habit,String day,String title,String local,long at,boolean exact,int id,String fp,int count){
    if(ByeolharuColdReminderKey.id(scope,habit,day)!=id ||
      !ByeolharuColdReminderKey.wrapupFingerprint(scope,habit,day,title,local,at,exact,count).equals(fp) ||
      !ByeolharuColdReminderKey.wrapupFingerprint(scope,habit,day,title,local,at,exact,count,false)
        .equals(fp.replace(":star-icon-v1","")))
      throw new AssertionError("Wrap-up reminder native identity mismatch");
  }
  static void checkDay(long at,String zone,String day){
    if(!ByeolharuColdReminderKey.recordDay(at,java.util.TimeZone.getTimeZone(zone)).equals(day))
      throw new AssertionError("Native record-day mismatch");
  }
  public static void main(String[] args){${vectors.join("\n")}}
}`);
  execFileSync("javac",["-encoding","UTF-8","-d",root,join(root,"ByeolharuColdReminderKey.java"),join(root,"Vectors.java")],{stdio:"inherit"});
  execFileSync("java",["-cp",root,"coldreminder.Vectors"],{stdio:"inherit"});
  console.log("PASS: "+vectors.length+" cross-language reminder identity and record-day vectors");

  // Compile the two pure Java canonicality helpers verbatim from the native
  // adapter. This exercises JVM timezone offsets/trim semantics independently
  // of the JS planner without pretending to compile Android framework code.
  const adapter=readFileSync(new URL("../native/widgets/ByeolharuColdReminder.java.template",import.meta.url),"utf8");
  const canonicalHelpers=adapter.match(/(    private static boolean trimSpace\(char c\) \{[\s\S]*?\n    \})[\s\S]*?(    private static boolean firstWallMinute\(long time,TimeZone zone\) \{[\s\S]*?\n    \})/);
  if(!canonicalHelpers)throw Error("Native wall minute/trim helper extraction failed");
  writeFileSync(join(root,"CanonicalVectors.java"),`package coldreminder;
import java.time.Instant;
import java.util.TimeZone;
public final class CanonicalVectors {
${canonicalHelpers[1]}
${canonicalHelpers[2]}
  static void minute(String time,String zone,boolean expected){
    if(firstWallMinute(Instant.parse(time).toEpochMilli(),TimeZone.getTimeZone(zone))!=expected)
      throw new AssertionError("Wall minute canonicality mismatch");
  }
  public static void main(String[] args){
    minute("2026-11-01T05:30:00Z","America/New_York",true);
    minute("2026-11-01T06:30:00Z","America/New_York",false);
    minute("2026-11-01T07:30:00Z","America/New_York",true);
    minute("2026-04-04T14:45:00Z","Australia/Lord_Howe",true);
    minute("2026-04-04T15:15:00Z","Australia/Lord_Howe",false);
    minute("2026-11-27T11:00:00Z","Asia/Seoul",true);
    for(char c:new char[]{9,10,13,32,0x00a0,0x1680,0x2000,0x200a,0x2028,0x2029,0x202f,0x205f,0x3000,0xfeff})
      if(!trimSpace(c))throw new AssertionError("Missing JS trim boundary");
    for(char c:new char[]{0,0x0085,0x180e,0x200b,0x2605,0xac00})
      if(trimSpace(c))throw new AssertionError("Extra JS trim boundary");
  }
}`);
  execFileSync("javac",["-encoding","UTF-8","-d",root,join(root,"CanonicalVectors.java")],{stdio:"inherit"});
  execFileSync("java",["-cp",root,"coldreminder.CanonicalVectors"],{stdio:"inherit"});
  console.log("PASS: native canonical repeated wall-minute and JS trim vectors (isolated helpers)");

  // Real Java worker lifecycle, independent of Android/Capacitor. The
  // application never joins a worker; this isolated test fixture may do so.
  const lease=readFileSync(new URL("../native/widgets/ByeolharuWidgetBridgeLease.java.template",import.meta.url),"utf8")
    .replaceAll("__PACKAGE__","coldreminder");
  writeFileSync(join(root,"ByeolharuWidgetBridgeLease.java"),lease);
  writeFileSync(join(root,"LeaseVectors.java"),`package coldreminder;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
public final class LeaseVectors {
  static void check(ByeolharuWidgetBridgeLease book,String expected){
    String actual=book.state();
    if(!expected.equals(actual))throw new AssertionError("Bridge lease "+actual+" != "+expected);
  }
  static class Worker {
    final CountDownLatch captured=new CountDownLatch(1),stop=new CountDownLatch(1);
    final Thread thread;
    Worker(ByeolharuWidgetBridgeLease book,ByeolharuWidgetBridgeLease.Lease lease) throws Exception {
      thread=new Thread(()->{
        book.workerCaptured(lease,Thread.currentThread()); captured.countDown();
        try{stop.await();}catch(InterruptedException e){Thread.currentThread().interrupt();}
      });
      thread.setDaemon(true);thread.start();
      if(!captured.await(5,TimeUnit.SECONDS))throw new AssertionError("Test worker failed to capture");
    }
    void finish() throws Exception {
      stop.countDown();thread.join(5000);
      if(thread.isAlive())throw new AssertionError("Test worker failed to stop");
    }
  }
  public static void main(String[] args) throws Exception {
    ByeolharuWidgetBridgeLease book=new ByeolharuWidgetBridgeLease();
    check(book,"new-process");
    var first=book.started();var w1=new Worker(book,first);
    check(book,"live-activity");
    if(!book.hasVisibleActivity())throw new AssertionError("created activity must block detached practice");
    book.activityHidden(first);
    if(book.hasVisibleActivity())throw new AssertionError("stopped activity must permit detached record");
    check(book,"live-activity"); // alarm/maintenance exclusivity stays closed
    var visible=book.started();
    if(!book.hasVisibleActivity())throw new AssertionError("second visible activity must block");
    book.activityHidden(visible);
    if(book.hasVisibleActivity())throw new AssertionError("all activities stopped");
    book.activityVisible(first);
    if(!book.hasVisibleActivity())throw new AssertionError("onStart must revoke detached record");
    var w0=new Worker(book,visible);book.destroyed(visible);w0.finish();
    book.destroyed(first);check(book,"worker-draining");
    var second=book.started();var w2=new Worker(book,second);
    check(book,"live-activity");book.destroyed(second);w2.finish();check(book,"worker-draining");
    w1.finish();check(book,"drained-process");
    var late=book.started();book.destroyed(late);check(book,"worker-unknown");
    var w3=new Worker(book,late);check(book,"worker-draining");w3.finish();check(book,"drained-process");
    var failedDestroy=book.started();var w4=new Worker(book,failedDestroy);w4.finish();
    check(book,"live-activity");book.destroyed(failedDestroy);check(book,"drained-process");
    var unknown=book.started();book.destroyed(unknown);
    var later=book.started();var w5=new Worker(book,later);book.destroyed(later);w5.finish();
    check(book,"worker-unknown");
    var ambiguousBook=new ByeolharuWidgetBridgeLease();var ambiguous=ambiguousBook.started();
    var a=new Worker(ambiguousBook,ambiguous);var b=new Worker(ambiguousBook,ambiguous);
    ambiguousBook.destroyed(ambiguous);a.finish();b.finish();check(ambiguousBook,"worker-unknown");
    var invalidBook=new ByeolharuWidgetBridgeLease();var invalid=invalidBook.started();
    invalidBook.workerCaptured(invalid,new Thread());invalidBook.destroyed(invalid);check(invalidBook,"worker-unknown");
  }
}`);
  execFileSync("javac",["-encoding","UTF-8","-d",root,join(root,"ByeolharuWidgetBridgeLease.java"),join(root,"LeaseVectors.java")],{stdio:"inherit"});
  execFileSync("java",["-cp",root,"coldreminder.LeaseVectors"],{stdio:"inherit"});
  console.log("PASS: process-local bridge worker lifecycle vectors (not an Android lifecycle test)");
  // Compile actual selector + bounded-drain decision from production source.
  // Target-only cancellation MUST not decode unrelated rows or hit the
  // restore inventory cap; a corrupt target key is never mistaken for absence.
  const keysHelper=adapter.match(/(    private static List<String> inventoryKeys\([^)]*\) \{[\s\S]*?\n    \})/);
  const coldPractice=readFileSync(new URL("../native/widgets/ByeolharuWidgetColdPractice.java.template",import.meta.url),"utf8");
  const waitHelper=coldPractice.match(/(    private static boolean mayWaitForWorker\([^)]*\)\{[\s\S]*?\n    \})/);
  if(!keysHelper||!waitHelper)throw Error("Target inventory / bounded worker wait helper extraction failed");
  writeFileSync(join(root,"CancelVectors.java"),`package coldreminder;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
public final class CancelVectors {
${keysHelper[1]}
${waitHelper[1]}
  static void check(boolean value){if(!value)throw new AssertionError("Target inventory or wait mismatch");}
  public static void main(String[] args){
    List<String> keys=new ArrayList<>();
    for(int k=1;k<=600;k++)keys.add(Integer.toString(k));
    keys.add("bad-unrelated-key");keys.add("1200000000");
    check(inventoryKeys(keys,1200000000,true).equals(List.of("1200000000")));
    check(inventoryKeys(keys,1200000001,true).isEmpty());
    check(inventoryKeys(keys,1200000000,false).equals(keys));
    check(inventoryKeys(keys,1200000001,false).size()==602);
    check(keys.size()==602);
    // Only a known draining worker, and within both budgets.
    check(mayWaitForWorker("worker-draining",100,1100,3000));
    check(!mayWaitForWorker("worker-draining",1100,1100,3000));
    check(!mayWaitForWorker("worker-draining",100,1100,850));
    for(String state:List.of("new-process","drained-process","live-activity","worker-unknown"))
      check(!mayWaitForWorker(state,100,1100,3000));
  }
}`);
  execFileSync("javac",["-encoding","UTF-8","-cp",root,"-d",root,join(root,"CancelVectors.java")],{stdio:"inherit"});
  execFileSync("java",["-cp",root,"coldreminder.CancelVectors"],{stdio:"inherit"});
  console.log("PASS: target-only cancellation inventory and bounded worker wait vectors");
} finally {rmSync(root,{recursive:true,force:true});}

// The same Android CI step also exercises single-owner native request routing.
await import("./test-widget-practice-routing.mjs");
