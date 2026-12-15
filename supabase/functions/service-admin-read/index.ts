import postgres from "npm:postgres@3.4.11";
import { executeRead, type Read } from "./database.mjs";
import { createReceiver } from "./receiver.mjs";
import { createVerifier } from "./verify.ts";

const SERVICE = "byeolharu" as const;
const enabled = () => Deno.env.get("SERVICE_ADMIN_READ_ENABLED") === "1";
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
  const execute = (q: Read) => sql.begin(tx => executeRead(tx, q));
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
