import postgres from "npm:postgres@3.4.11";
import { createReceiver } from "./receiver.mjs";
import { createVerifier } from "./verify.ts";

const SERVICE = "byeolharu" as const;
const enabled = () => Deno.env.get("SERVICE_ADMIN_READ_ENABLED") === "1";
type Read = { requestId: string; actorId: string; expiresAt: number; service: string; operation: string; input: Record<string, unknown> };
function unavailable() {
  return new Response('{"error":"UNAVAILABLE"}', { status:503, headers:{"content-type":"application/json","cache-control":"private, no-store, max-age=0","x-content-type-options":"nosniff"} });
}

function restrictedDsn(raw: string, projectUrl: string): string {
  const project = new URL(projectUrl);
  const ref = /^([a-z0-9]{20})\.supabase\.co$/.exec(project.hostname)?.[1];
  const db = new URL(raw);
  if (!ref || project.protocol !== "https:" || project.pathname !== "/" || project.search || project.hash ||
      db.protocol !== "postgresql:" || db.pathname !== "/postgres" || db.search || db.hash || !db.password) throw Error("Invalid database config");
  const direct = db.hostname === "db." + ref + ".supabase.co" && db.port === "5432" && db.username === "service_admin_reader";
  const pooled = /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(db.hostname) &&
    db.port === "6543" && db.username === "service_admin_reader." + ref;
  if (!direct && !pooled) throw Error("Invalid database role or project");
  return raw;
}
async function init() {
  const verify = await createVerifier(SERVICE, Deno.env.get("SERVICE_ADMIN_READ_KEYRING") ?? "");
  const dsn = restrictedDsn(Deno.env.get("SERVICE_ADMIN_READ_DSN") ?? "", Deno.env.get("SUPABASE_URL") ?? "");
  const sql = postgres(dsn, { ssl: { rejectUnauthorized: true }, prepare:false, max:1, connect_timeout:3, idle_timeout:10, onnotice:()=>{} });
  const execute = async (q: Read) => await sql.begin(async tx => {
    await tx`set local statement_timeout = '2500ms'`;
    await tx`set local lock_timeout = '750ms'`;
    const rows = await tx`select admin_read_private.execute_read(${q.requestId}::uuid, ${q.actorId}::uuid, ${q.expiresAt}::bigint, ${q.service}::text, ${q.operation}::text, ${JSON.stringify(q.input)}::jsonb) as result`;
    return rows[0]?.result ?? null;
  });
  return createReceiver({ service:SERVICE, enabled, verify, execute, extendedEnabled: () => Deno.env.get("SERVICE_ADMIN_EXTENDED_READ_ENABLED") === "1" });
}
let handler: ReturnType<typeof init> | undefined;
Deno.serve(async request => {
  if (!enabled()) return unavailable();
  try {
    handler ??= init().catch(error => { handler=undefined; throw error; });
    return await (await handler)(request);
  } catch { return unavailable(); }
});
