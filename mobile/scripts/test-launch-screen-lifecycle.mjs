// Execute the launch-only methods from the native template using a virtual
// main-thread clock and fake WebView/AndroidX provider. This is a behavioral
// regression test of scheduling/cleanup, not an Android rendering test.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const activity = readFileSync(new URL("../native/MainActivity.java.template", import.meta.url), "utf8");
function sliceBetween(start, end) {
  const from = activity.indexOf(start);
  const to = activity.indexOf(end, from);
  assert.ok(from >= 0 && to > from, "Missing launch source boundaries");
  return activity.slice(from, to);
}
const constants = sliceBetween("    private static final long LAUNCH_HOLD_MIN_MS", "    // React owns");
const fields = sliceBetween("    private long launchDeadline;", "    private ByeolharuWidgetBridgeLease");
const methods = sliceBetween("    private void beginLaunch(", "    private void handleNativeBack()");
const source = String.raw`
import java.util.*;
import java.util.function.*;

class LaunchVectors {
    ${constants}
    ${fields}
    private final Handler handler = new Handler();
    private final WebView web = new WebView();
    private final SplashScreen splash = new SplashScreen();
    private final Window window = new Window();
    private boolean isFinishing() { return false; }
    private boolean isDestroyed() { return false; }
    private WebView currentWebView() { return web; }
    private Window getWindow() { return window; }
    ${methods}

    static class SystemClock {
        static long now;
        static long uptimeMillis() { return now; }
    }
    static class Build {
        static class VERSION { static final int SDK_INT = 36; }
        static class VERSION_CODES { static final int O = 26; }
    }
    static class ValueAnimator {
        static boolean enabled = true;
        static boolean areAnimatorsEnabled() { return enabled; }
    }
    static class Handler {
        record Task(long at, Runnable action) {}
        final List<Task> tasks = new ArrayList<>();
        void postAtTime(Runnable action, long at) {
            tasks.add(new Task(Math.max(at, SystemClock.now), action));
        }
        void postDelayed(Runnable action, long delay) {
            postAtTime(action, SystemClock.now + delay);
        }
        void removeCallbacks(Runnable action) { tasks.removeIf(t -> t.action == action); }
        void advance(long to) {
            while (true) {
                var next = tasks.stream().filter(t -> t.at <= to)
                    .min(Comparator.comparingLong(Task::at)).orElse(null);
                if (next == null) break;
                tasks.remove(next);
                SystemClock.now = next.at;
                next.action.run();
            }
            SystemClock.now = to;
        }
    }
    static class WebView {
        abstract static class VisualStateCallback { abstract public void onComplete(long requestId); }
        String result = "\"presentable\"";
        final Queue<String> replies = new ArrayDeque<>();
        int reads;
        boolean neverReply, delayVisual;
        VisualStateCallback visual;
        void evaluateJavascript(String script, Consumer<String> callback) {
            reads++;
            if (!neverReply) callback.accept(replies.isEmpty() ? result : replies.remove());
        }
        void postVisualStateCallback(long id, VisualStateCallback callback) {
            if (delayVisual) visual = callback;
            else callback.onComplete(id);
        }
    }
    static class SplashScreen {
        BooleanSupplier keep;
        Consumer<SplashScreenViewProvider> exit;
        void setKeepOnScreenCondition(BooleanSupplier condition) { keep = condition; }
        void setOnExitAnimationListener(Consumer<SplashScreenViewProvider> callback) { exit = callback; }
        boolean held() { return keep.getAsBoolean(); }
        void deliverExit(SplashScreenViewProvider provider) { exit.accept(provider); }
    }
    static class Window {
        View getDecorView() { return new View(null); }
    }
    static class View {
        final Animator animator;
        View(Handler handler) { animator = new Animator(handler); }
        Animator animate() { return animator; }
        void postInvalidateOnAnimation() {}
    }
    static class Animator {
        final Handler handler;
        long duration;
        Runnable end;
        boolean stall;
        Animator(Handler handler) { this.handler = handler; }
        Animator alpha(float value) { require(value == 0f, "fade to transparent"); return this; }
        Animator setDuration(long ms) { duration = ms; return this; }
        Animator withEndAction(Runnable action) { end = action; return this; }
        void start() { if (!stall) handler.postDelayed(end, duration); }
        void cancel() { if (end != null) handler.removeCallbacks(end); }
    }
    static class SplashScreenViewProvider {
        final View view;
        int removals;
        SplashScreenViewProvider(Handler handler) { view = new View(handler); }
        View getView() { return view; }
        void remove() { removals++; }
    }
    static void require(boolean ok, String label) {
        if (!ok) throw new AssertionError(label);
    }
    static LaunchVectors start(boolean eligible) {
        SystemClock.now = 0;
        ValueAnimator.enabled = true;
        LaunchVectors launch = new LaunchVectors();
        launch.beginLaunch(launch.splash, 0, eligible);
        return launch;
    }
    SplashScreenViewProvider exit() {
        var provider = new SplashScreenViewProvider(handler);
        splash.deliverExit(provider);
        return provider;
    }
    public static void main(String[] args) {
        var a = start(true);
        a.handler.advance(999);
        require(a.splash.held() && a.web.reads == 0, "minimum window, no stale early read");
        a.handler.advance(1000);
        require(!a.splash.held() && a.web.reads == 2, "ready after visual recheck");
        var fade = a.exit();
        require(fade.view.animator.duration == 200 && fade.removals == 0, "200ms fade");
        a.handler.advance(1199);
        require(fade.removals == 0, "fade still visible");
        a.handler.advance(1200);
        require(fade.removals == 1 && a.handler.tasks.isEmpty(), "finish removes once and cleans deadline");

        var b = start(true);
        b.web.replies.add("\"presentable\"");
        b.web.replies.add("\"preparing\"");
        b.handler.advance(1000);
        require(b.splash.held(), "ready->preparing during visual request retains splash");
        b.handler.advance(1080);
        require(!b.splash.held(), "next stable ready permits release");
        b.cancelLaunch();
        require(b.exit().removals == 1, "late exit listener after pause removes without fade");

        var c = start(true);
        c.web.result = "\"preparing\"";
        c.handler.advance(1600);
        require(c.splash.held(), "real loading inside budget stays behind splash");
        c.web.result = "\"presentable\"";
        c.handler.advance(1640);
        require(!c.splash.held(), "local data ready before cap");

        var d = start(true);
        d.web.delayVisual = true;
        d.handler.advance(1999);
        require(d.splash.held(), "pending visual callback");
        d.handler.advance(2000);
        require(!d.splash.held() && d.exit().removals == 1, "independent cap even if renderer stalls");
        d.web.visual.onComplete(1);
        require(!d.launchReadyToFade && d.handler.tasks.isEmpty(), "late callback cannot revive hold");

        var e = start(true);
        e.web.neverReply = true;
        e.handler.advance(2000);
        require(!e.splash.held() && e.exit().removals == 1, "missing JS callback is bounded");

        var f = start(true);
        f.web.result = "\"preparing\"";
        f.handler.advance(1959);
        f.web.result = "\"presentable\"";
        f.handler.advance(1960);
        var late = new SplashScreenViewProvider(f.handler);
        late.view.animator.stall = true;
        f.splash.deliverExit(late);
        require(late.view.animator.duration == 40, "fade shortened near deadline");
        f.handler.advance(2000);
        require(late.removals == 1, "deadline removes a stalled animation");

        var g = start(true);
        g.handler.advance(1000);
        var interrupted = g.exit();
        g.cancelLaunch();
        g.handler.advance(2500);
        require(interrupted.removals == 1 && g.handler.tasks.isEmpty(), "cancel during fade removes once");

        var h = start(true);
        h.handler.advance(1000);
        ValueAnimator.enabled = false;
        require(h.exit().removals == 1, "system disabled animations skips fade");

        var i = start(false);
        i.handler.advance(1000);
        require(!i.splash.held() && i.splash.exit == null && i.web.reads == 0,
            "restore/deep link does not acquire custom hold or fade");

        var j = start(true);
        j.cancelLaunch();
        j.handler.advance(2500);
        require(!j.splash.held() && j.web.reads == 0 && j.exit().removals == 1,
            "pause before minimum cancels queued checks");
        System.out.println("Native launch lifecycle vectors passed (virtual clock/provider; not a device test)");
    }
}
`;
const dir = mkdtempSync(join(tmpdir(), "byeolharu-launch-"));
try {
  const path = join(dir, "LaunchVectors.java");
  writeFileSync(path, source);
  execFileSync("java", [path], { stdio: "inherit" });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
