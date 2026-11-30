import { describe, expect, it, vi } from "vitest";
import { readAndroidLocalIdentity, ANDROID_AUTH_KEY, VERIFIED_USER_KEY } from "../lib/supabase/android-local-identity";
import { MemberRepository, LocalRepository } from "../lib/habits/repository";
import { SupabaseTransport } from "../lib/habits/sync";
import type { SupabaseClient } from "@supabase/supabase-js";

const id = crypto.randomUUID();
const session = { user: { id, email_confirmed_at: "2026-01-01", email: "test@example.invalid" },
  expires_at: 1, access_token: "synthetic", refresh_token: "synthetic-refresh" };
function storage(values: Record<string,string | undefined> = {}) {
  return { getItem: (key: string) => values[key] ?? null };
}
describe("Android local identity, separate from server access", () => {
  it("reopens the same previously verified local identity despite expired or near-expiry credentials", () => {
    for (const expires_at of [1, Date.now()/1000 + 5, Date.now()/1000 + 3600]) {
      const values = { [ANDROID_AUTH_KEY]: JSON.stringify({...session, expires_at}), [VERIFIED_USER_KEY]: id };
      const local = readAndroidLocalIdentity(storage(values));
      if (local.kind !== "member") throw Error("expected member");
      expect(local.user.id).toBe(id);
      expect(local.unchanged()).toBe(true);
      // A concurrent account/session change invalidates a captured write guard.
      values[ANDROID_AUTH_KEY] = JSON.stringify({...session, access_token: "changed"});
      expect(local.unchanged()).toBe(false);
    }
  });
  it("never treats partial, unconfirmed, mismatched, absent-token or corrupt cache as guest or member", () => {
    expect(readAndroidLocalIdentity(storage()).kind).toBe("guest");
    for (const values of [
      { [VERIFIED_USER_KEY]: id },
      { [ANDROID_AUTH_KEY]: JSON.stringify(session) },
      { [VERIFIED_USER_KEY]: crypto.randomUUID(), [ANDROID_AUTH_KEY]: JSON.stringify(session) },
      { [VERIFIED_USER_KEY]: id, [ANDROID_AUTH_KEY]: "bad" },
      { [VERIFIED_USER_KEY]: id, [ANDROID_AUTH_KEY]: JSON.stringify({...session, user:{id}}) },
      { [VERIFIED_USER_KEY]: id, [ANDROID_AUTH_KEY]: JSON.stringify({...session, refresh_token:""}) },
    ]) expect(readAndroidLocalIdentity(storage(values)).kind).toBe("unverified");
    expect(readAndroidLocalIdentity({ getItem: () => { throw Error("storage unavailable"); } }).kind).toBe("unverified");
  });
  it("a cache-only member adapter cannot create a missing scope; unhydrated scope cannot seed a local day", async () => {
    const original = new MemberRepository(id);
    try {
      await original.initialize();
      const before = await original.state();
      const unknownId=crypto.randomUUID(), missing = new MemberRepository(unknownId, true);
      try {
        await expect(missing.state()).rejects.toThrow("storage_unavailable");
        // Even an accidental initialize call must not create a row.
        await expect(missing.initialize()).rejects.toThrow("storage_unavailable");
        await expect(missing.state()).rejects.toThrow("storage_unavailable");
      } finally { missing.close(); }
      const cached = new MemberRepository(id, true);
      try {
        await cached.ensureDay();
        expect(await cached.state()).toEqual(before);
        await original.mutate(s=>{s.hydrated=true;});
        await cached.ensureDay();
        const state=await cached.state();
        expect(state.hydrated).toBe(true);
        expect(state.outbox).toHaveLength(1);
        expect((await original.load()).history).toHaveProperty((await cached.load()).day);
        await expect(cached.changeHabits(h=>h,()=>false)).rejects.toThrow("account_changed");
        expect(await cached.state()).toEqual(state);
      } finally { cached.close(); }
    } finally { original.close(); await LocalRepository.purgeScope("member:"+id); }
  });
  it("classifies transport refresh failure as waiting, not authorization; explicit rejection still blocks RPC", async () => {
    for (const [error, expected] of [
      [{name:"AuthRetryableFetchError",status:0}, "network_unavailable"],
      [{code:"refresh_token_not_found",status:400}, "auth_required"],
      [{status:401}, "auth_required"],
    ] as const) {
      const getUser=vi.fn(), rpc=vi.fn(), rejected=vi.fn();
      const client={auth:{getSession:vi.fn().mockResolvedValue({ data:{session:null}, error }), getUser},rpc} as unknown as SupabaseClient;
      await expect(new SupabaseTransport(client,id,rejected).pull(0)).rejects.toThrow(expected);
      expect(rejected).toHaveBeenCalledTimes(expected === "auth_required" ? 1 : 0);
      expect(getUser).not.toHaveBeenCalled();
      expect(rpc).not.toHaveBeenCalled();
    }
  });
  it("revokes only on definitive online identity rejection, never on transient getUser failure", async () => {
    for (const [error, user, expected] of [
      [{status:503}, null, "sync_server_error"],
      [{status:429}, null, "network_unavailable"],
      [{code:"bad_jwt",status:401}, null, "auth_required"],
      [null, {...session.user,id:crypto.randomUUID()}, "auth_required"],
    ] as const) {
      const rpc=vi.fn(), rejected=vi.fn();
      const getUser=vi.fn().mockResolvedValue({data:{user},error});
      const client={auth:{getSession:vi.fn().mockResolvedValue({data:{session},error:null}),getUser},rpc} as unknown as SupabaseClient;
      await expect(new SupabaseTransport(client,id,rejected).pull(0)).rejects.toThrow(expected);
      expect(getUser).toHaveBeenCalledWith(session.access_token);
      expect(rejected).toHaveBeenCalledTimes(expected === "auth_required" ? 1 : 0);
      expect(rpc).not.toHaveBeenCalled();
    }
  });

});
