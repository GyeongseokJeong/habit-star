import { describe, expect, it } from "vitest";
import { LocalRepository } from "../lib/habits/repository";
import { buildWidgetActionProjection } from "../lib/habits/widget-summary";
import { newWidgetCommandGeneration, recoverableWidgetProjection, recoverWidgetPracticeCommand, widgetRefreshScopeMatches } from "../lib/habits/widget-command-recovery";
import { readWidgetCommandGeneration, writeWidgetCommandGeneration } from "../mobile/packaged-guest/widget-command-generation";

const ORIGIN = "https://localhost";
async function setup() {
  const id = crypto.randomUUID();
  const r = new LocalRepository("member:" + id, () => [], { getItem: () => null });
  await r.initialize();
  await r.mutate(s => { s.hydrated = true; });
  await r.ensureDay();
  const habit = { id: crypto.randomUUID(), title: "독서", icon: "📚", timeGroup: "night" as const,
    alarmEnabled: false, completed: false, rating: 0, memo: "private memo" };
  await r.create(habit);
  return { r, id, habit };
}
describe("widget recoverable handles (no cold write)", () => {
  it("recovers the same validated command from a fresh snapshot and only a generation secret", async () => {
    const {r,id,habit} = await setup();
    try {
      const snapshot = await r.load();
      const original = buildWidgetActionProjection(snapshot,id);
      const generation = newWidgetCommandGeneration(original.summary!);
      const projected = await recoverableWidgetProjection(original,generation);
      const key = projected.summary!.rows[0].actionKey!;
      expect(key).toMatch(/^[0-9a-f-]{36}$/);
      expect(key).not.toBe(original.summary!.rows[0].actionKey);
      expect(JSON.stringify(projected.summary)).not.toContain(habit.id);
      expect(JSON.stringify(projected.summary)).not.toContain(id);
      expect(JSON.stringify(projected.summary)).not.toContain("private memo");
      const before = await r.state();
      await writeWidgetCommandGeneration(ORIGIN,generation);
      const stored = await readWidgetCommandGeneration(ORIGIN);
      expect(stored).toEqual(generation);
      expect(Object.keys(stored!).sort()).toEqual(["expiresAt","nonce"]);
      expect(await recoverWidgetPracticeCommand(await r.load(),id,key,stored!)).toEqual(projected.commands.get(key));
      // An unchanged committed snapshot, independently loaded by another
      // runtime, retains the same launcher handles for this valid daily secret.
      const identical=await recoverableWidgetProjection(buildWidgetActionProjection(await r.load(),id),stored!);
      expect(identical.summary).toEqual(projected.summary);
      expect(await r.state()).toEqual(before);
      expect(await widgetRefreshScopeMatches(key,id,generation)).toBe(true);
      expect(await widgetRefreshScopeMatches(key,"other-account",generation)).toBe(false);
      expect(await widgetRefreshScopeMatches(key,null,generation)).toBe(false);
      expect(await widgetRefreshScopeMatches(key,id,newWidgetCommandGeneration(original.summary!))).toBe(false);
      expect(await widgetRefreshScopeMatches(key,id,generation,generation.expiresAt)).toBe(false);
      expect(await recoverWidgetPracticeCommand(snapshot,"other-account",key,generation)).toBeNull();
      expect(await recoverWidgetPracticeCommand(snapshot,id,key,newWidgetCommandGeneration(original.summary!))).toBeNull();
      expect(await recoverWidgetPracticeCommand(snapshot,id,key,generation,new Date(generation.expiresAt))).toBeNull();
      expect(await recoverWidgetPracticeCommand(snapshot,id,"invalid",generation)).toBeNull();
      // Exact V1 keys from an upgraded installation still recover a command
      // but cannot be used as a read-only stale refresh proof.
      const c=projected.commands.get(key)!;
      const encoder=new TextEncoder();
      const secret=await crypto.subtle.importKey("raw",encoder.encode(generation.nonce),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
      const digest=new Uint8Array(await crypto.subtle.sign("HMAC",secret,encoder.encode(JSON.stringify([
        "byeolharu-widget-command-v1",generation.expiresAt,c.scope,c.day,c.habitId,c.revision,c.version,
        c.expectedCompleted,c.expectedRating,c.completed,
      ]))));
      const hex=Array.from(digest.slice(0,16),b=>b.toString(16).padStart(2,"0")).join("");
      const legacy=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join("-");
      expect(await recoverWidgetPracticeCommand(snapshot,id,legacy,generation)).toEqual(c);
      expect(await widgetRefreshScopeMatches(legacy,id,generation)).toBe(false);
      await r.update(habit.id,{completed:true,rating:4});
      expect(await recoverWidgetPracticeCommand(await r.load(),id,legacy,generation)).toBeNull();
      expect(await recoverWidgetPracticeCommand(await r.load(),id,key,generation)).toBeNull();
      expect(await widgetRefreshScopeMatches(key,id,generation)).toBe(true);
      await r.update(habit.id,{completed:false,rating:0});
      expect(await recoverWidgetPracticeCommand(await r.load(),id,key,generation)).toBeNull();
    } finally { await writeWidgetCommandGeneration(ORIGIN,null); r.close(); }
  });
  it("replaces a generation and clears it without creating a record queue", async () => {
    const {r,id} = await setup();
    try {
      const summary = buildWidgetActionProjection(await r.load(),id).summary!;
      const a = newWidgetCommandGeneration(summary), b = newWidgetCommandGeneration(summary);
      await writeWidgetCommandGeneration(ORIGIN,a);
      await writeWidgetCommandGeneration(ORIGIN,b);
      expect(await readWidgetCommandGeneration(ORIGIN)).toEqual(b);
      expect(await readWidgetCommandGeneration(ORIGIN,b.expiresAt)).toBeNull();
      expect(await readWidgetCommandGeneration("https://example.com")).toBeNull();
      await expect(writeWidgetCommandGeneration("https://example.com",a)).rejects.toThrow("widget_generation_origin");
      await writeWidgetCommandGeneration(ORIGIN,null);
      expect(await readWidgetCommandGeneration(ORIGIN)).toBeNull();
    } finally { await writeWidgetCommandGeneration(ORIGIN,null); r.close(); }
  });
});
