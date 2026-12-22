import type { Page } from "@playwright/test";

export async function entities(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("byeolharu-v2");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    try {
      return await new Promise((resolve, reject) => {
        const req = db.transaction("scopes").objectStore("scopes").get("guest");
        req.onsuccess = () => resolve(req.result.entities);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  });
}
