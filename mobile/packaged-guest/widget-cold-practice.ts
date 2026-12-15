import { readAndroidLocalIdentity } from "../../lib/supabase/android-local-identity";
import { widgetPracticeBlocked } from "../../lib/habits/widget-practice";
import { LocalRepository } from "../../lib/habits/repository";
import { buildWidgetActionProjection, buildWidgetSummary, type WidgetSummary } from "../../lib/habits/widget-summary";
import { recoverableWidgetProjection, recoverWidgetPracticeCommand, widgetRefreshScopeMatches } from "../../lib/habits/widget-command-recovery";
import { decideCommittedColdReminder, type ColdReminderDecision, type ColdReminderTransport } from "./cold-reminder-transport";
import { readWidgetCommandGeneration } from "./widget-command-generation";

const ORIGIN = "https://localhost";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type StorageRead = Pick<Storage, "getItem">;
type Identity = { memberId: string | null; unchanged: () => boolean };
/** Offline local authority only, consistent with the app's previously verified
 * member cache. Never infer identity from a widget key, refresh a session,
 * copy tokens to native, or silently fall back to guest on corrupt auth.
 */
export function coldWidgetIdentity(storage: StorageRead): Identity | null {
  if (widgetPracticeBlocked(storage)) return null;
  const identity = readAndroidLocalIdentity(storage);
  if (identity.kind === "unverified") return null;
  return { memberId: identity.kind === "member" ? identity.user.id : null,
    unchanged: () => !widgetPracticeBlocked(storage) && identity.unchanged() };
}

export type ColdWidgetResult = { status: "saved" | "not-ready" | "stale" | "error"; summary?: WidgetSummary; backupPending?: true; weeklyRefresh?: true; alarm?: ColdReminderDecision };
export async function runColdWidgetPractice(input: { origin: string; actionKey: string; deadline: number;
    storage: StorageRead; nativeAllowed: () => boolean; reminderTransport?: ColdReminderTransport }): Promise<ColdWidgetResult> {
  let repo: LocalRepository | undefined;
  let saved = false, savedMember = false;
  const savedResult = (extra: Omit<ColdWidgetResult,"status"> = {}): ColdWidgetResult =>
    ({status:"saved", ...extra, ...(savedMember ? {backupPending:true as const} : {})});
  try {
    const {origin,actionKey,deadline,storage,nativeAllowed} = input;
    if (origin !== ORIGIN || !UUID.test(actionKey) || !Number.isFinite(deadline) ||
        deadline <= Date.now() || deadline - Date.now() > 8000 || !nativeAllowed()) return {status:"not-ready"};
    const identity = coldWidgetIdentity(storage);
    if (!identity) return {status:"not-ready"};
    const allowed = () => Date.now() < deadline && identity.unchanged() && nativeAllowed();
    const generation = await readWidgetCommandGeneration(origin);
    if (!generation || !allowed()) return {status:"not-ready"};
    // No initialize(), ensureDay(), migration, or scope creation on widget taps.
    repo = new LocalRepository(identity.memberId ? "member:" + identity.memberId : "guest",
      () => [], undefined, Intl.DateTimeFormat().resolvedOptions().timeZone, true);
    const original = await repo.load();
    const command = await recoverWidgetPracticeCommand(original, identity.memberId, actionKey, generation);
    if (!allowed()) return {status:"stale"};
    if (!command) {
      // Unknown and other-scope handles must not reveal the current user's
      // projection. Only a native-approved key with a matching generation /
      // scope proof can recover a stale display; never replay its tap.
      if (!await widgetRefreshScopeMatches(actionKey, identity.memberId, generation) || !allowed())
        return {status:"stale"};
      const projection = buildWidgetActionProjection(original, identity.memberId);
      const summary = projection.summary && projection.summary.expiresAt === generation.expiresAt
        ? (await recoverableWidgetProjection(projection, generation)).summary : null;
      const latest = await readWidgetCommandGeneration(origin);
      return summary && latest?.nonce === generation.nonce && latest.expiresAt === generation.expiresAt && allowed()
        ? {status:"stale", summary} : {status:"stale"};
    }
    // Recheck the exact generation after asynchronous recovery, then use the
    // existing transaction's own synchronous guard/revision/version checks.
    const latest = await readWidgetCommandGeneration(origin);
    if (!latest || latest.nonce !== generation.nonce || latest.expiresAt !== generation.expiresAt || !allowed())
      return {status:"stale"};
    if (await repo.applyWidgetPractice(command, allowed) !== "saved") return {status:"stale"};
    saved = true;
    savedMember = identity.memberId !== null;
    if (!allowed()) return savedResult();
    const snapshot = await repo.load();
    if (!allowed()) return savedResult();
    // Never synthesize a check state. Publish only the freshly committed snapshot.
    const display = buildWidgetSummary(snapshot, identity.memberId);
    if (!display) return savedResult();
    let summary=display;
    try {
      const projection=buildWidgetActionProjection(snapshot, identity.memberId);
      if (projection.summary && projection.commands.size) {
        // Use the same valid daily secret. Changed record revisions produce
        // new signed handles without racing a stopped WebView's publication.
        const recovered=await recoverableWidgetProjection(projection,generation);
        if (!allowed()) return savedResult();
        summary=recovered.summary ?? display;
      }
    } catch { /* retain display; no new command handle unless committed */ }
    // A weekly action may change several future reservations. Let the existing
    // scoped full reconciler handle that inventory, never the one-alarm protocol.
    if (command.weeklyRevision) {
      const fresh = await repo.loadToday();
      if (!allowed() || fresh.day!==command.day || fresh.state.localRevision!==command.revision+1) return savedResult();
      return savedResult({summary,weeklyRefresh:true});
    }
    const transport=input.reminderTransport;
    if (!transport) return savedResult({summary});
    // The result includes only a decision. Native applies it once if the same
    // request, native inventory and clock still permit, independently of saved.
    const repository=repo;
    const alarm=await decideCommittedColdReminder({
      snapshot,command,memberId:identity.memberId,storage,allowed,transport,
      freshSnapshot:async()=>{
        const current=await repository.load();
        const currentGeneration=await readWidgetCommandGeneration(origin);
        return currentGeneration && currentGeneration.nonce === generation.nonce &&
          currentGeneration.expiresAt === generation.expiresAt ? current : null;
      },
    });
    if (!allowed()) return savedResult();
    // An intervening generation/revision/day change invalidates the earlier
    // projection as well as the alarm. Do not publish stale action handles.
    if (alarm.kind === "defer" && "reason" in alarm && alarm.reason === "stale-commit")
      return savedResult({alarm});
    return savedResult({summary,alarm});
  } catch { return saved ? savedResult() : {status:"error"}; }
  finally { repo?.close(); }
}
