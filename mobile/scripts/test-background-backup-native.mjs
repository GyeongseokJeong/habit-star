// Execute the current Java decision methods with fake platform boundaries.
// Does not simulate JobScheduler delivery, actual Android WebView or network.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const source=readFileSync(new URL("../native/widgets/ByeolharuBackgroundSync.java.template",import.meta.url),"utf8");
function fromTo(start,end){
  const a=source.indexOf(start),b=source.indexOf(end,a+start.length);
  assert.ok(a>=0&&b>a,`Missing native decision: ${start}`);
  return source.slice(a,b);
}
const java=`
class BackgroundBackupVectors {
    static int ID=8114;
    static boolean enabled=true, unlocked=true, connected=true;
    static boolean live, drained=true, widget, maintenance;
    static long now=0;
    static class SystemClock { static long elapsedRealtime(){return now;} }
    static class JobParameters { final int id; JobParameters(int id){this.id=id;} int getJobId(){return id;} }
    static boolean enabled(BackgroundBackupVectors c){return enabled;}
    static boolean unlocked(BackgroundBackupVectors c){return unlocked;}
    static boolean connected(BackgroundBackupVectors c,JobParameters p){return connected;}
    static class ByeolharuWidgetColdPractice {
        static boolean hasActivity(){return live;}
        static boolean reminderProcessExclusive(){return drained;}
    }
    static class ByeolharuWidgetProvider { static boolean practicePending(){return widget;} }
    static class ByeolharuOfflineMaintenance { static boolean running(){return maintenance;} }
    static class Log { static void i(String tag,String message){} }
    static final String TAG="test";
    static class Handler {
        Runnable task;
        void post(Runnable r){task=r;}
        void drain(){Runnable r=task;task=null;r.run();}
    }
    static Handler MAIN=new Handler();
    static Run active;
    ${fromTo("    private static boolean enabledFor(", "    private static boolean enabled(Context c)") }
    ${fromTo("    private static String exclusiveBlock()", "    private static boolean connected(")}
    ${fromTo("    static boolean validReport(", "    private final class Run")}
    ${fromTo("    @Override public boolean onStartJob(", "    @Override public boolean onStopJob(").replace("@Override ","")}
    class Run {
        final JobParameters params;
        final long elapsedDeadline=40000,deadline=Long.MAX_VALUE;
        boolean finished,opened,retry,notified;
        String result,reason;
        Run(JobParameters p){params=p;}
        BackgroundBackupVectors owner(){return BackgroundBackupVectors.this;}
        ${fromTo("        String gateBlock()", "        public final class Gate")}
        void open(){if(stopIfBlocked())return;opened=true;}
        void finish(String result,boolean retry,boolean notify,String reason,int requests){
            this.result=result;this.reason=reason;this.retry=retry;this.notified=notify;finished=true;active=null;
        }
    }
    static void check(boolean check,String name){if(!check)throw new AssertionError(name);}
    public static void main(String[] args){
        String debugPackage="io.github.gyeongseokjeong.byeolharu.packagedgueststep9",releasePackage="app.byeolharu.android";
        for(int sdk:new int[]{24,27,28,36})for(String pkg:new String[]{debugPackage,releasePackage,"other"})
          for(boolean debug:new boolean[]{false,true})for(boolean releaseEnabled:new boolean[]{false,true}){
            boolean expected=sdk>=28&&((debug&&pkg.equals(debugPackage)&&!releaseEnabled)||(!debug&&pkg.equals(releasePackage)&&releaseEnabled));
            check(enabledFor(sdk,pkg,debug,releaseEnabled)==expected,"build/package/SDK gate");
          }
        BackgroundBackupVectors worker=new BackgroundBackupVectors();
        check(!worker.onStartJob(new JobParameters(1)),"unexpected ID");
        enabled=false;check(!worker.onStartJob(new JobParameters(ID)),"non-debug gate");enabled=true;
        unlocked=false;
        check(worker.onStartJob(new JobParameters(ID)),"locked job must be retained for retry");
        Run locked=active;MAIN.drain();
        check(!locked.opened&&locked.retry&&locked.notified&&"locked".equals(locked.reason),"locked no renderer, scheduler retry");
        unlocked=true;
        check(worker.onStartJob(new JobParameters(ID)),"schedule after unlock");
        Run run=active;MAIN.drain();check(run.opened&&run.allowed(),"exclusive validated runtime");
        check(!worker.onStartJob(new JobParameters(ID)),"no duplicate job");
        connected=false;check("network-unvalidated".equals(run.gateBlock()),"network gate");connected=true;
        live=true;check("activity-live".equals(run.gateBlock()),"activity gate");live=false;
        drained=false;check("plugin-not-drained".equals(run.gateBlock()),"worker drain gate");drained=true;
        widget=true;check("widget-active".equals(run.gateBlock()),"widget gate");widget=false;
        maintenance=true;check("maintenance-active".equals(run.gateBlock()),"maintenance gate");maintenance=false;
        now=40000;check(run.stopIfBlocked()&&"deadline".equals(run.reason)&&run.retry,"elapsed deadline");
        check(validReport("done","confirmed",2),"verified result");
        check(validReport("done","no-sendable-work",1),"conflicts not confirmation");
        check(!validReport("done","confirmed",0),"no HTTP is not confirmed");
        check(validReport("deferred","token-window",0),"expired deferral");
        check(!validReport("deferred","token-window",1),"deferral cannot claim no I/O after HTTP");
        check(validReport("retry","unexpected-error",-1),"unknown count only on wrapper failure");
        check(!validReport("retry","work-remaining",-1),"invalid count");
        check(!validReport("done","arbitrary sensitive text",2),"reject raw reasons");
        check(!validReport("arbitrary sensitive text","confirmed",2),"reject raw result");
        check(!validReport("done","terminal-error",2),"reject mismatched outcome");
        check(!validReport("done","confirmed",100001),"reject implausible count");
    }
}
`;
const dir=mkdtempSync(join(tmpdir(),"background-acceptance-"));
try{
  const file=join(dir,"BackgroundBackupVectors.java");
  writeFileSync(file,java);
  execFileSync("java",[file],{stdio:"inherit"});
  console.log("PASS: native locked dispatch, exclusive gates, deadline and closed background report protocol");
}finally{rmSync(dir,{recursive:true,force:true});}
