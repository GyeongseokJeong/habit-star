import type { Page } from "@playwright/test";
import { captureLegacy, migrateLegacy } from "../../../lib/habits/migration";
import { openHome } from "./open-home";

/** Reproduce the original guest seed in isolated storage only, including its
 * baseline for real-practice and cleanup checks. Never overwrite a real fixture. */
export async function previousInstall(page: Page, label?: string) {
  await openHome(page, label);
  const day = await page.evaluate(() => {
    const d = new Date();
    if (d.getHours() < 5) d.setDate(d.getDate() - 1);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
  });
  const migration = migrateLegacy(captureLegacy({getItem:()=>null}), day, [
    { id:crypto.randomUUID(), title:"미온수 한 잔 & 영양제", icon:"💧", timeGroup:"morning", scheduledTime:"07:00", alarmEnabled:true, completed:true, rating:0, memo:"일어나자마자 상쾌하게 비타민 충전" },
    { id:crypto.randomUUID(), title:"독서 30분 & TOP 50 책장", icon:"📚", timeGroup:"night", scheduledTime:"21:30", alarmEnabled:true, completed:false, rating:0, memo:"" },
  ]);
  await page.evaluate(seed => new Promise<void>((resolve, reject) => {
    const req = indexedDB.open("byeolharu-v2");
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction("scopes", "readwrite");
      const store = tx.objectStore("scopes");
      const read = store.get("guest");
      read.onsuccess = () => {
        const state = read.result;
        if (!state || Object.keys(state.entities).some(key=>key.startsWith("habits:"))) return tx.abort();
        for (const row of seed.entities) if (row.kind !== "days") state.entities[row.key] = row;
        state.migration.entities = seed.entities;
        store.put(state, "guest");
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => reject(new Error("Previous installation needs a fresh guest"));
    };
    req.onerror = () => reject(req.error);
  }), migration);
  await page.reload();
}
