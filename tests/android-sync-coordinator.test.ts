import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AndroidSyncCoordinator, ANDROID_SYNC_POLICY as P, type SyncAttempt } from "../lib/habits/android-sync-coordinator";

const done: SyncAttempt = {status:"completed",pending:false};
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);
function fixture(run = vi.fn<(_: boolean) => Promise<SyncAttempt>>().mockResolvedValue(done)) {
  let online=true, foreground=true, active=true, wallOffset=0;
  const offlineManual=vi.fn();
  const c=new AndroidSyncCoordinator({
    online:()=>online, foreground:()=>foreground, active:()=>active, run, offlineManual,
    clock:()=>performance.now(),wallClock:()=>Date.now()+wallOffset,random:()=>0.5,
  });
  return { c, run, offlineManual,
    online(value:boolean){online=value;c.connectivityChanged();},
    foreground(value:boolean){foreground=value;c.foregroundChanged();},
    dispose(){active=false;c.stop();},
    wallJump(ms:number){wallOffset+=ms;},
  };
}
beforeEach(()=>vi.useFakeTimers());
afterEach(()=>vi.useRealTimers());

describe("Android member coordinator",()=>{
  it("hydrates immediately, polls idle every fifteen minutes instead of every thirty seconds", async()=>{
    const f=fixture();
    f.c.start();await advance(0);
    expect(f.run).toHaveBeenCalledTimes(1);
    await advance(P.idleMs-1);
    expect(f.run).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(f.run).toHaveBeenCalledTimes(2);
    f.dispose();
  });
  it("batches sustained edits without sliding or starving, and does not send metadata-only events",async()=>{
    const f=fixture();f.c.start();await advance(0);
    f.c.changed();await advance(4999);f.c.changed();
    await advance(5000);f.c.changed();await advance(5000);
    expect(f.run).toHaveBeenCalledTimes(1);
    await advance(1);expect(f.run).toHaveBeenCalledTimes(2);
    await advance(30_000);expect(f.run).toHaveBeenCalledTimes(2);
    f.dispose();
  });
  it("keeps all triggers network-free while offline, including manual, and coalesces real reconnect",async()=>{
    const f=fixture();f.online(false);f.c.start();f.c.changed();
    await f.c.manual();expect(f.offlineManual).toHaveBeenCalledOnce();
    await advance(P.idleMs*2);expect(f.run).not.toHaveBeenCalled();
    f.online(true);f.online(true);f.c.foregroundChanged();
    await advance(0);expect(f.run).toHaveBeenCalledTimes(1);
    f.online(true);await advance(1000);expect(f.run).toHaveBeenCalledTimes(1);
    f.dispose();
  });
  it("pauses queued work when native activity is inactive and resumes stale work only once",async()=>{
    const f=fixture();f.c.start();await advance(0);
    f.c.changed();f.foreground(false);
    await advance(P.idleMs*2);await f.c.manual();
    expect(f.run).toHaveBeenCalledTimes(1);
    f.foreground(true);f.foreground(true);await advance(0);
    expect(f.run).toHaveBeenCalledTimes(2);
    f.dispose();
  });
  it("uses elapsed time for retries despite a backward clock jump, and resumes after suspended wall time",async()=>{
    const f=fixture();f.c.start();await advance(0);
    f.wallJump(-3_600_000);f.c.changed();await advance(P.batchMs);
    expect(f.run).toHaveBeenCalledTimes(2);
    f.foreground(false);f.wallJump(7_200_000);f.foreground(true);await advance(0);
    expect(f.run).toHaveBeenCalledTimes(3);
    f.dispose();
  });
  it("joins manual and automatic requests in flight, then drains remaining work in another bounded batch",async()=>{
    let finish!: (r:SyncAttempt)=>void;
    const run=vi.fn<(_:boolean)=>Promise<SyncAttempt>>()
      .mockImplementationOnce(()=>new Promise(resolve=>finish=resolve)).mockResolvedValue(done);
    const f=fixture(run);f.c.start();await advance(0);
    const manual=f.c.manual();
    f.c.changed();await advance(P.batchMs);
    expect(run).toHaveBeenCalledTimes(1);
    finish({status:"completed",pending:true});await manual;await advance(0);
    expect(run).toHaveBeenCalledTimes(2);
    await advance(P.batchMs);expect(run).toHaveBeenCalledTimes(2);
    f.dispose();
  });
  it("drains a >100-item batch without waiting for the idle poll",async()=>{
    const f=fixture(vi.fn<(_:boolean)=>Promise<SyncAttempt>>()
      .mockResolvedValueOnce({status:"completed",pending:true}).mockResolvedValue(done));
    f.c.start();await advance(0);await advance(P.batchMs-1);
    expect(f.run).toHaveBeenCalledTimes(1);
    await advance(1);expect(f.run).toHaveBeenCalledTimes(2);
    f.dispose();
  });
  it("uses increasing transient backoff and a real reconnect can expedite recovery, never duplicate online events",async()=>{
    const f=fixture(vi.fn<(_:boolean)=>Promise<SyncAttempt>>()
      .mockResolvedValueOnce({status:"failed",error:"network_unavailable"})
      .mockResolvedValueOnce({status:"failed",error:"sync_rate_limited"}).mockResolvedValue(done));
    f.c.start();await advance(0);f.online(true);f.c.changed();
    await advance(P.retryBaseMs-1);expect(f.run).toHaveBeenCalledTimes(1);
    await advance(1);expect(f.run).toHaveBeenCalledTimes(2);
    await advance(P.retryBaseMs*2-1);expect(f.run).toHaveBeenCalledTimes(2);
    f.online(false);f.online(true);await advance(0);expect(f.run).toHaveBeenCalledTimes(3);
    f.dispose();
  });
  it("does not silently retry invalid/authorization failures; explicit action can retry",async()=>{
    const f=fixture(vi.fn<(_:boolean)=>Promise<SyncAttempt>>()
      .mockResolvedValueOnce({status:"failed",error:"operation_id_reused"}).mockResolvedValue(done));
    f.c.start();await advance(0);f.c.changed();f.online(false);f.online(true);
    f.foreground(false);f.foreground(true);await advance(P.idleMs*3);
    expect(f.run).toHaveBeenCalledTimes(1);
    await f.c.manual();expect(f.run).toHaveBeenLastCalledWith(true);
    expect(f.run).toHaveBeenCalledTimes(2);f.dispose();
  });
  it("backs off on a skipped account lock without pretending success",async()=>{
    const f=fixture(vi.fn<(_:boolean)=>Promise<SyncAttempt>>()
      .mockResolvedValueOnce({status:"skipped"}).mockResolvedValue(done));
    f.c.start();await advance(0);await advance(P.lockRetryMs-1);
    expect(f.run).toHaveBeenCalledTimes(1);
    await advance(1);expect(f.run).toHaveBeenCalledTimes(2);f.dispose();
  });
  it("stopping a member invalidates queued work and completion of the old in-flight task",async()=>{
    let finish!: (r:SyncAttempt)=>void;
    const f=fixture(vi.fn<(_:boolean)=>Promise<SyncAttempt>>()
      .mockImplementationOnce(()=>new Promise(resolve=>finish=resolve)));
    f.c.start();await advance(0);f.c.changed();
    const joined=f.c.manual();f.dispose();finish({status:"completed",pending:true});
    await joined;await advance(P.idleMs*3);await f.c.manual();
    expect(f.run).toHaveBeenCalledTimes(1);
    const next=fixture();next.c.start();await advance(0);
    expect(next.run).toHaveBeenCalledTimes(1);next.dispose();
  });
});
