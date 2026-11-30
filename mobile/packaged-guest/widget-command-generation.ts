import { openDB } from "idb";
import { validWidgetCommandGeneration, type WidgetCommandGeneration } from "../../lib/habits/widget-command-recovery";

const DB = "byeolharu-widget-command-generation-v1";
const STORE = "generation";
const KEY = "current";

/** One replaceable generation; not a queue, identity store, or authoritative record. */
export async function writeWidgetCommandGeneration(origin: string, value: WidgetCommandGeneration | null, stillAllowed = () => true): Promise<void> {
  if (origin !== "https://localhost") throw Error("widget_generation_origin");
  if (value && !validWidgetCommandGeneration(value)) throw Error("widget_generation_invalid");
  const db = await openDB(DB, 1, { upgrade(db) { db.createObjectStore(STORE); } });
  try {
    const tx = db.transaction(STORE, "readwrite");
    try {
      if (!stillAllowed()) throw Error("widget_generation_stale");
      // Retire the navigation-only secret from upgraded installations.
      await tx.store.delete("detail-secret");
      if (!stillAllowed()) throw Error("widget_generation_stale");
      if (value) await tx.store.put({ nonce: value.nonce, expiresAt: value.expiresAt }, KEY);
      else await tx.store.delete(KEY);
      if (!stillAllowed()) throw Error("widget_generation_stale");
      await tx.done;
    } catch (error) {
      try { tx.abort(); } catch {}
      await tx.done.catch(() => {});
      throw error;
    }
  } finally { db.close(); }
}

export async function readWidgetCommandGeneration(origin: string, now = Date.now()): Promise<WidgetCommandGeneration | null> {
  if (origin !== "https://localhost") return null;
  // Abort creation if no generation DB exists; a reader never seeds data.
  try {
    const db = await openDB(DB, 1, {
      upgrade(_db, _old, _new, tx) {
        // Handle the expected rejection of the aborted upgrade as well as
        // the open request; never create a database on the read path.
        void tx.done.catch(() => {});
        tx.abort();
      },
    });
    try {
      const value: unknown = await db.get(STORE, KEY);
      return validWidgetCommandGeneration(value, now) ? { nonce: value.nonce, expiresAt: value.expiresAt } : null;
    } finally { db.close(); }
  } catch { return null; }
}
