import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { LocalRepository } from "../lib/habits/repository";
import { SyncEngine, SupabaseTransport, nextSendableOperation, type CloudTransport } from "../lib/habits/sync";
import { entityKey, type Operation } from "../lib/habits/domain";
import { failurePhase } from "../lib/habits/sync-status";

const empty = {entities:[],cursor:0,conflicts:[]};
const policy = {singlePullWhenIdle:true};
async function member(hydrated=true) {
  const r=new LocalRepository("member:"+crypto.randomUUID());
  await r.initialize();await r.mutate(s=>{s.hydrated=hydrated;});return r;
}
function operation():Operation {
  const id=crypto.randomUUID();
  return {id:crypto.randomUUID(),changes:[{key:entityKey("habits",id),id,kind:"habits",day:"",base:null,
    data:{title:"local",icon:"📚",timeGroup:"day",alarmEnabled:false,scheduledTime:null,position:0},deleted:false}]};
}
describe("Android scheduled engine",()=>{
  it("uses one incremental pull for hydrated idle members; cursor zero preserves full restore and web retains both pulls",async()=>{
    const r=await member(), pull=vi.fn().mockResolvedValue(empty), apply=vi.fn();
    try {
      await r.mutate(s=>{s.cursor=17;});
      await new SyncEngine(r,{pull,apply},policy).run();
      expect(pull.mock.calls).toEqual([[17]]);expect(apply).not.toHaveBeenCalled();
      expect((await r.state()).sync?.phase).toBe("succeeded");
      await r.mutate(s=>{s.cursor=0;s.sync={phase:"waiting"};});
      pull.mockClear();await new SyncEngine(r,{pull,apply},policy).run();
      expect(pull.mock.calls).toEqual([[-1]]);
      pull.mockClear();await new SyncEngine(r,{pull,apply}).run();
      expect(pull.mock.calls).toEqual([[-1],[0]]);
    } finally {r.close();}
  });
  it("initial hydration still requires the final pull and never marks failed first-login sync as success",async()=>{
    const r=await member(false), pull=vi.fn().mockResolvedValueOnce(empty).mockRejectedValueOnce(Error("network_unavailable"));
    try {
      await expect(new SyncEngine(r,{pull,apply:vi.fn()},policy).run()).rejects.toThrow("network_unavailable");
      expect(pull.mock.calls).toEqual([[-1],[0]]);
      const s=await r.state();expect(s.hydrated).toBe(true);expect(s.sync?.phase).toBe("waiting");
      expect(s.sync?.lastSuccessAt).toBeUndefined();
    } finally {r.close();}
  });
  it("a lost apply response leaves the same durable operation ID, the retry verifies with final pull",async()=>{
    const r=await member(), op=operation(), pull=vi.fn().mockResolvedValue(empty);
    const apply=vi.fn<CloudTransport["apply"]>()
      .mockRejectedValueOnce(Error("network_unavailable"))
      .mockResolvedValueOnce({status:"applied",entities:[],revision:1});
    try {
      await r.mutate(s=>{s.outbox=[op];});
      const engine=new SyncEngine(r,{pull,apply},policy);
      await expect(engine.run()).rejects.toThrow("network_unavailable");
      expect((await r.state()).outbox).toEqual([op]);
      await engine.run();
      expect(apply.mock.calls.map(([o])=>o.id)).toEqual([op.id,op.id]);
      expect(pull).toHaveBeenCalledTimes(3);
      expect((await r.state()).outbox).toEqual([]);
    } finally {r.close();}
  });
  it("bounded engine work leaves additional sendable operations for the scheduler and does not spin on conflict-only queues",async()=>{
    const r=await member(), ops=Array.from({length:101},operation);
    const cloud:CloudTransport={pull:vi.fn().mockResolvedValue(empty),
      apply:vi.fn().mockResolvedValue({status:"applied",entities:[],revision:1})};
    try {
      await r.mutate(s=>{s.outbox=ops;});
      const engine=new SyncEngine(r,cloud,policy);await engine.run();
      const pending=await r.state();
      expect(cloud.apply).toHaveBeenCalledTimes(100);
      expect(nextSendableOperation(pending)?.id).toBe(ops[100].id);
      expect(pending.sync?.phase).toBe("waiting");
      await engine.run();expect((await r.state()).outbox).toEqual([]);
      const blocked=operation();
      await r.mutate(s=>{s.outbox=[blocked];s.conflicts=[{id:"conflict",operation:blocked,remote:[],resolved:false}];});
      expect(nextSendableOperation(await r.state())).toBeUndefined();
      await engine.run();
      expect(cloud.apply).toHaveBeenCalledTimes(101);
      expect((await r.state()).sync?.phase).toBe("waiting");
    } finally {r.close();}
  });
  it("account guard blocks a late response before persisting it",async()=>{
    const r=await member(), op=operation();
    let active=true;
    try {
      await r.mutate(s=>{s.outbox=[op];});
      const engine=new SyncEngine(r,{pull:async()=>empty,apply:async()=>{
        active=false;return {status:"applied",entities:[],revision:1};
      }},{...policy,active:()=>active});
      await engine.run();expect((await r.state()).outbox).toEqual([op]);
      expect((await r.state()).sync?.lastSuccessAt).toBeUndefined();
    } finally {r.close();}
  });
});
describe("Android transport guard and RPC error classification",()=>{
  const uid=crypto.randomUUID();
  function fixture(status=200,error:unknown=null) {
    const getSession=vi.fn().mockResolvedValue({data:{session:{access_token:"fixture"}},error:null});
    const getUser=vi.fn().mockResolvedValue({data:{user:{id:uid,email_confirmed_at:"yes"}},error:null});
    const setHeader=vi.fn().mockResolvedValue({status,error,data:empty});
    const rpc=vi.fn().mockReturnValue({setHeader});
    return {client:{auth:{getSession,getUser},rpc} as unknown as SupabaseClient,getSession,getUser,rpc,setHeader};
  }
  it("blocks all traffic offline and rechecks scope after Auth completes",async()=>{
    const f=fixture(),guard=vi.fn(()=>{throw Error("network_unavailable");});
    await expect(new SupabaseTransport(f.client,uid,undefined,guard).pull(0)).rejects.toThrow("network_unavailable");
    expect(f.getSession).not.toHaveBeenCalled();
    let active=true;
    f.getUser.mockImplementation(async()=>{active=false;return {data:{user:{id:uid,email_confirmed_at:"yes"}},error:null};});
    await expect(new SupabaseTransport(f.client,uid,undefined,()=>{if(!active)throw Error("account_changed");}).pull(0))
      .rejects.toThrow("account_changed");
    expect(f.rpc).not.toHaveBeenCalled();
  });
  it.each([[0,"network_unavailable","waiting"],[429,"sync_rate_limited","waiting"],
    [503,"sync_server_error","failed"],[401,"sync_auth_retry","waiting"],
    [400,"invalid_operation","failed"]] as const)("classifies status %s without dropping local proof",async(status,code,phase)=>{
      const f=fixture(status,{message:"invalid_operation"}), rejected=vi.fn();
      await expect(new SupabaseTransport(f.client,uid,rejected,()=>{}).pull(0)).rejects.toThrow(code);
      expect(failurePhase(Error(code))).toBe(phase);
      expect(rejected).not.toHaveBeenCalled();
    });
  it("explicit owner rejection still revokes locally verified access",async()=>{
    const f=fixture(403,{message:"auth_required"}),rejected=vi.fn();
    await expect(new SupabaseTransport(f.client,uid,rejected,()=>{}).pull(0)).rejects.toThrow("auth_required");
    expect(rejected).toHaveBeenCalledOnce();
    const gateway=fixture(401,{message:"JWT expired"});
    await expect(new SupabaseTransport(gateway.client,uid).pull(0)).rejects.toThrow("auth_required");
  });
});
