// Run the actual provider routing methods against a virtual main thread and
// fake platform boundaries. This does not simulate Android WebView timing.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const provider = readFileSync(new URL("../native/widgets/ByeolharuWidgetProvider.java.template", import.meta.url), "utf8");
const from = provider.indexOf("    private static void tryCold(");
const to = provider.indexOf("    static synchronized void completeCold(", from);
assert.ok(from >= 0 && to > from);
const lease = readFileSync(new URL("../native/widgets/ByeolharuWidgetBridgeLease.java.template", import.meta.url), "utf8").replace("package __PACKAGE__;", "");
const java = `
import java.util.*;
class RoutingVectors {
    static class Context {}
    static class JSObject extends HashMap<String,Object> {
        String optString(String key) { return (String)getOrDefault(key,""); }
        boolean optBoolean(String key) { return Boolean.TRUE.equals(get(key)); }
    }
    static class Handler {
        final List<Runnable> tasks = new ArrayList<>();
        void post(Runnable r) { tasks.add(r); }
        void drain() { while(!tasks.isEmpty())tasks.remove(0).run(); }
    }
    static final Context c=new Context();
    static final Handler MAIN=new Handler();
    static PracticeRequest pending;
    static boolean keyCurrent=true;
    static int publications,completions;
    static class PracticeRequest {
        final String requestId=UUID.randomUUID().toString(), key="key";
        final int widget=1;
        long deadline=System.currentTimeMillis()+8000;
        boolean claimed,cold;
    }
    static class ByeolharuWidgetColdPractice {
        static boolean stopped;
        static int starts;
        static boolean detachedPracticeAllowed(){return stopped;}
        static void start(Context c,String id,String key,long deadline){starts++;}
    }
    static boolean currentKey(Context c,int widget,String key){return keyCurrent;}
    static void publish(Context c,JSObject data){publications++;}
    static void complete(Context c,String id,String result){
        if(pending!=null&&pending.requestId.equals(id)){pending=null;completions++;}
    }
    static void check(boolean yes,String why){if(!yes)throw new AssertionError(why);}
    static JSObject payload(PracticeRequest r){
        JSObject p=new JSObject();p.put("requestId",r.requestId);p.put("actionKey",r.key);return p;
    }
    static PracticeRequest request(boolean stopped){
        ByeolharuWidgetColdPractice.stopped=stopped;keyCurrent=true;
        return pending=new PracticeRequest();
    }
    ${provider.slice(from,to)}
    public static void main(String[] args) throws Exception {
        ByeolharuWidgetBridgeLease leases=new ByeolharuWidgetBridgeLease();
        check(!leases.hasVisibleActivity(),"new process");
        var a=leases.started();check(leases.hasVisibleActivity(),"onCreate closes gate");
        leases.activityHidden(a);check(!leases.hasVisibleActivity(),"onStop opens record gate");
        check(leases.hasActivity()&&"live-activity".equals(leases.state()),"alarm exclusivity stays closed");
        var b=leases.started();check(leases.hasVisibleActivity(),"second activity closes gate");
        leases.activityHidden(b);check(!leases.hasVisibleActivity(),"both stopped");
        leases.activityVisible(a);check(leases.hasVisibleActivity(),"onStart before JS resume");
        leases.destroyed(a);check(!leases.hasVisibleActivity(),"remaining stopped");

        var warm=request(true);
        check(claim(c,payload(warm)),"warm accepts first");
        tryCold(c,warm,false);check(ByeolharuWidgetColdPractice.starts==0,"claimed never retried");
        completeWarm(c,warm.requestId,"saved");MAIN.drain();
        check(pending==null&&completions==1,"warm finishes once");

        var cold=request(true);
        tryCold(c,cold,false);
        check(cold.claimed&&cold.cold&&coldAllowed(c,cold.requestId),"unclaimed stopped request transfers");
        check(ByeolharuWidgetColdPractice.starts==1,"start once");
        tryCold(c,cold,false);check(ByeolharuWidgetColdPractice.starts==1,"no duplicate renderer");
        check(!claim(c,payload(cold)),"late warm claim denied");
        completeWarm(c,cold.requestId,"not-ready");MAIN.drain();
        check(pending==cold,"late warm finish ignored");
        JSObject ready=new JSObject();ready.put("ready",true);
        check(!publishFromActivity(c,ready)&&publications==0,"projection cannot steal cold key");
        check(publishFromActivity(c,new JSObject())&&publications==1,"privacy clear allowed");
        keyCurrent=false;check(!coldAllowed(c,cold.requestId),"revoked consent/key denies cold");
        keyCurrent=true;ByeolharuWidgetColdPractice.stopped=false;
        check(!coldAllowed(c,cold.requestId),"activity restart invalidates cold");
        check(publishFromActivity(c,ready)&&publications==2,"resumed activity may republish committed state");
        complete(c,cold.requestId,"timeout");
        var follow=request(true);
        completeWarm(c,cold.requestId,"saved");MAIN.drain();
        check(pending==follow&&!follow.claimed,"old completion cannot affect new request");

        completeWarm(c,follow.requestId,"not-ready");MAIN.drain();
        check(follow.cold&&coldAllowed(c,follow.requestId),"unclaimed warm decline falls back");
        complete(c,follow.requestId,"saved");
        var foreground=request(false);
        tryCold(c,foreground,false);
        check(!foreground.claimed&&pending==foreground,"visible activity not bypassed");
        completeWarm(c,foreground.requestId,"not-ready");MAIN.drain();
        check(pending==null,"visible decline finishes normally");

        var expired=request(true);expired.deadline=0;
        tryCold(c,expired,true);check(pending==null&&!expired.claimed,"expiry blocks fallback");
        var revoked=request(true);keyCurrent=false;
        tryCold(c,revoked,true);check(pending==null&&!revoked.claimed,"stale key blocks fallback");
    }
}
`;
// Keep real lease imports at the top of the source file.
const leaseClass=lease.slice(lease.indexOf("final class ByeolharuWidgetBridgeLease"));
const dir=mkdtempSync(join(tmpdir(),"widget-routing-"));
try {
    const file=join(dir,"RoutingVectors.java");
    writeFileSync(file,java.replace("class RoutingVectors", "class ByeolharuWidgetProvider") + "\n" + leaseClass);
    // The provider method uses its own class monitor. Source-file execution
    // compiles the exact methods using the Java 21 runtime/compiler module.
    execFileSync("java",[file],{stdio:"inherit"});
    console.log("PASS: widget warm/cold routing, late callbacks, lifecycle and privacy vectors");
} finally { rmSync(dir,{recursive:true,force:true}); }
