import { buildWidgetActionProjection, type WidgetSummary } from "./widget-summary";
import type { Snapshot } from "./repository";
import type { WidgetPracticeCommand } from "./widget-practice";

/** Per-publication secret only. No user ID, habit ID, rating or auth state is persisted. */
export type WidgetCommandGeneration = { nonce: string; expiresAt: number };
type Projection = ReturnType<typeof buildWidgetActionProjection>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MAX_TTL = 36 * 60 * 60 * 1000;

export function validWidgetCommandGeneration(value: unknown, now = Date.now()): value is WidgetCommandGeneration {
  if (!value || typeof value !== "object") return false;
  const g = value as WidgetCommandGeneration;
  return typeof g.nonce === "string" && UUID.test(g.nonce) &&
    Number.isSafeInteger(g.expiresAt) && g.expiresAt > now && g.expiresAt - now <= MAX_TTL;
}

export function newWidgetCommandGeneration(summary: WidgetSummary): WidgetCommandGeneration {
  return { nonce: crypto.randomUUID(), expiresAt: summary.expiresAt };
}

function scopeFor(memberId: string | null): string {
  return memberId === null ? "guest" : "member:" + memberId;
}

async function signer(g: WidgetCommandGeneration) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(g.nonce),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const digest = async (fields: unknown[], size: number) => {
    const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(JSON.stringify(fields))));
    return Array.from(bytes.slice(0, size), b => b.toString(16).padStart(2, "0")).join("");
  };
  const fields = (c: WidgetPracticeCommand) => [g.expiresAt, c.scope, c.day, c.habitId,
    c.revision, c.version, c.expectedCompleted, c.expectedRating, c.completed, ...(c.weeklyRevision ? [c.weeklyRevision] : [])];
  const scopeTags = new Map<string, Promise<string>>();
  const scopeTag = (scope: string) => {
    let tag = scopeTags.get(scope);
    if (!tag) {
      tag = digest(["byeolharu-widget-scope-v2", g.expiresAt, scope], 8);
      scopeTags.set(scope, tag);
    }
    return tag;
  };
  const uuid = (hex: string) => [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
  return {
    scopeTag,
    // A UUID-shaped opaque 64-bit scope tag + 64-bit command tag. Native
    // MUST still check the exact displayed key before any claim. The scope
    // tag alone permits only read-only stale refresh, never a record write.
    sign: async (c: WidgetPracticeCommand) => uuid(
      await scopeTag(c.scope) + await digest(["byeolharu-widget-command-v2", ...fields(c)], 8)),
    // Upgraded installations can still execute their previous EXACT key;
    // legacy keys without scope proof must not refresh an unknown row.
    legacy: async (c: WidgetPracticeCommand) => uuid(await digest(["byeolharu-widget-command-v1", ...fields(c)], 16)),
  };
}

/** Stale refresh needs proof of current scope AND generation, independent of
 * command revision. No scope identifier is stored or sent to native. */
export async function widgetRefreshScopeMatches(actionKey: string, verifiedMemberId: string | null,
    generation: WidgetCommandGeneration, now = Date.now()): Promise<boolean> {
  if (!UUID.test(actionKey) || !validWidgetCommandGeneration(generation, now)) return false;
  try {
    const { scopeTag } = await signer(generation);
    return actionKey.replace(/-/g, "").slice(0,16) === await scopeTag(scopeFor(verifiedMemberId));
  } catch { return false; }
}

/** Remap the existing validated projection; the launcher still gets only opaque UUID-shaped handles. */
export async function recoverableWidgetProjection(projection: Projection, generation: WidgetCommandGeneration, now = Date.now()): Promise<Projection> {
  if (!projection.summary || !validWidgetCommandGeneration(generation, now) ||
      projection.summary.expiresAt !== generation.expiresAt) throw Error("widget_generation_invalid");
  const { sign } = await signer(generation);
  const commands = new Map<string, WidgetPracticeCommand>();
  const rows = await Promise.all(projection.summary.rows.map(async row => {
    if (!row.actionKey) return { ...row };
    const command = projection.commands.get(row.actionKey);
    if (!command) throw Error("widget_command_missing");
    const key = await sign(command);
    if (commands.has(key)) throw Error("widget_key_collision");
    commands.set(key, command);
    return { ...row, actionKey: key };
  }));
  return { summary: { ...projection.summary, rows }, commands };
}

/** Read-only recovery contract. Caller MUST independently authenticate the active scope,
 * load its existing committed snapshot, and validate native consent/claim/deadline.
 * Never choose an account from a handle or apply the command here.
 */
export async function recoverWidgetPracticeCommand(snapshot: Snapshot, verifiedMemberId: string | null,
    actionKey: string, generation: WidgetCommandGeneration, now = new Date()): Promise<WidgetPracticeCommand | null> {
  if (!UUID.test(actionKey) || !validWidgetCommandGeneration(generation, now.getTime())) return null;
  const projection = buildWidgetActionProjection(snapshot, verifiedMemberId, now);
  if (!projection.summary || projection.summary.expiresAt !== generation.expiresAt) return null;
  try {
    const recovered = await recoverableWidgetProjection(projection, generation, now.getTime());
    const current = recovered.commands.get(actionKey);
    if (current) return current;
    // V1 compatibility is restricted to an exact, currently valid command.
    // An old key for a changed revision/account cannot regain authority.
    const { legacy } = await signer(generation);
    for (const command of projection.commands.values()) {
      if (await legacy(command) === actionKey) return command;
    }
    return null;
  } catch { return null; }
}
