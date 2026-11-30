import { createClient, type Session } from "@supabase/supabase-js";
import { ANDROID_AUTH_KEY, VERIFIED_USER_KEY, readAndroidLocalIdentity } from "../../lib/supabase/android-local-identity";
import { LocalRepository } from "../../lib/habits/repository";
import { SyncEngine, SupabaseTransport } from "../../lib/habits/sync";
import { wantsBackgroundBackup } from "../../lib/habits/sync-queue";

/** Debug feasibility only. The OS job has a separate bounded lifetime, no
 * UI, no session refresh, no second credential store and no native record IO.
 * No data, identifiers, exception text or tokens are returned to Java. */
export type BackgroundBackupResult = "done" | "retry" | "deferred" | "auth-denied" | "blocked";
export const BACKGROUND_MAX_MS = 40_000;
const RPC_PATHS = new Set(["initialize_profile", "pull_changes", "apply_operation"].map(n => "/rest/v1/rpc/" + n));

export function allowedBackupRequest(cloudOrigin: string, url: string, method: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.origin === cloudOrigin &&
      !parsed.username && !parsed.password && !parsed.hash &&
      ((method === "GET" && parsed.pathname === "/auth/v1/user") ||
        (method === "POST" && RPC_PATHS.has(parsed.pathname)));
  } catch { return false; }
}

type Input = {
  origin: string;
  deadline: number;
  storage: Pick<Storage,"getItem" | "removeItem">;
  nativeAllowed: () => boolean;
  /** Invalidate the native display first, while the lease still belongs to
   * this job. No scope or token crosses this fixed native boundary. */
  clearRejectedDisplay: () => boolean;
  supabaseUrl: string;
  publishableKey: string;
  fetch?: typeof fetch;
};

export async function runBackgroundBackup(input: Input): Promise<BackgroundBackupResult> {
  const { origin, deadline, storage, nativeAllowed, supabaseUrl, publishableKey } = input;
  let repo: LocalRepository | undefined;
  let engine: SyncEngine | undefined;
  let rejected = false;
  try {
    if (origin !== "https://localhost" || !Number.isFinite(deadline) ||
        deadline <= Date.now() || deadline - Date.now() > BACKGROUND_MAX_MS ||
        !nativeAllowed() || navigator.onLine === false || !navigator.locks ||
        typeof AbortSignal.any !== "function" || typeof AbortSignal.timeout !== "function" ||
        !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(supabaseUrl) ||
        !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) return "deferred";
    const identity = readAndroidLocalIdentity(storage);
    if (identity.kind !== "member") return "deferred";
    const session = JSON.parse(storage.getItem(ANDROID_AUTH_KEY) ?? "null") as Session | null;
    // Do not rotate a refresh token in a killable detached job: losing the
    // refresh response could strand the foreground SDK's session. Require an
    // already-verified access token with room for the entire job + margin.
    if (!session || !identity.unchanged() || session.user.id !== identity.user.id ||
        !session.expires_at || session.expires_at * 1000 < deadline + 15_000)
      return "deferred";
    const active = () => Date.now() < deadline && nativeAllowed() && identity.unchanged();
    const guard = () => {
      if (!active()) throw Error("sync_deferred");
      if (navigator.onLine === false) throw Error("network_unavailable");
    };
    repo = new LocalRepository("member:" + identity.user.id, () => [], undefined, undefined, true);
    const state = await repo.state();
    if (!active() || !wantsBackgroundBackup(state)) return "deferred";
    const client = createClient(supabaseUrl, publishableKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: (resource, init) => {
        guard();
        const url = resource instanceof Request ? resource.url : String(resource);
        const method = (init?.method ?? (resource instanceof Request ? resource.method : "GET")).toUpperCase();
        if (!allowedBackupRequest(supabaseUrl, url, method)) throw Error("sync_deferred");
        const remaining = Math.min(6000, deadline - Date.now());
        if (remaining <= 0) throw Error("sync_deferred");
        return (input.fetch ?? fetch)(resource, {
          ...init, redirect: "error", credentials: "omit", cache: "no-store",
          signal: AbortSignal.any([...(init?.signal ? [init.signal] : []), AbortSignal.timeout(remaining)]),
        });
      }},
    });
    // Auth is used solely to verify this exact existing bearer. The normal
    // SDK storage remains read-only here. No getSession/refresh on this client.
    const transport = new SupabaseTransport({
      rpc: client.rpc.bind(client),
      auth: {
        getSession: async () => { guard(); return {data:{session},error:null}; },
        getUser: client.auth.getUser.bind(client.auth),
      },
    }, identity.user.id, () => {
      if (!active()) return;
      // A real denial must not leave the revoked member visible in the
      // launcher. Clear the fixed projection before removing local proof.
      if (input.clearRejectedDisplay() && active()) {
        storage.removeItem(VERIFIED_USER_KEY);
        rejected = true;
      }
    }, guard);
    engine = new SyncEngine(repo, transport, { singlePullWhenIdle:true, active, maxOperations:10, canStart:wantsBackgroundBackup });
    const outcome = await engine.run();
    if (rejected) return "auth-denied";
    if (!active() || outcome?.status !== "completed") return "retry";
    const fresh = await repo.state();
    if (!active()) return "retry";
    return wantsBackgroundBackup(fresh) ? "retry" : "done";
  } catch (error) {
    if (rejected) return "auth-denied";
    const message = error instanceof Error ? error.message : "";
    // Distinguish preflight from failures after an engine might have
    // changed local state; the native side refreshes projections only
    // after actual work. Unknown/terminal failures wait for foreground.
    if (!engine) return "deferred";
    return /network_unavailable|sync_server_error|sync_rate_limited|sync_deferred/.test(message)
      ? "retry" : "blocked";
  } finally { engine?.stop(); repo?.close(); }
}
