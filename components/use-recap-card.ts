import { useState, useEffect, useRef } from "react";
import { paintRecap, type RecapCard } from "@/lib/constellation/recap-card";
import { revealDuration } from "@/lib/constellation/recap-motion";

// The owner creates a fresh cache on a record snapshot or identity change.
// Retain only compressed, finished images, never an in-progress canvas.
export class RecapCache {
  private readonly entries = new Map<string, Blob>();
  get(key: string) {
    return this.entries.get(key);
  }
  remember(key: string, png: Blob) {
    this.entries.delete(key);
    if (png.size > 4 * 1024 * 1024) return;
    this.entries.set(key, png);
    if (this.entries.size > 3)
      this.entries.delete(this.entries.keys().next().value!);
  }
}
async function prepare(
  canvas: HTMLCanvasElement,
  data: RecapCard,
  cached: Blob | undefined,
  signal: AbortSignal,
) {
  if (cached) {
    const url = URL.createObjectURL(cached);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      signal.throwIfAborted();
      const ctx = canvas.getContext("2d");
      if (!ctx) throw Error();
      ctx.drawImage(img, 0, 0);
      return cached;
    } catch {
      signal.throwIfAborted();
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return paintRecap(canvas, data, signal);
}

export function useRecapCard(data: RecapCard, cache: RecapCache) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [blob, ready] = useState<Blob | null>(null);
  const [phase, setPhase] = useState<"pending" | "delay" | "late" | "error">(
    "pending",
  );
  const [duration, reveal] = useState<number | null>(null);
  const [attempt, next] = useState(0);
  // CalendarShare remounts for every change to the complete card payload.
  const initial = useRef(data);
  const store = useRef(cache);
  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    const start = performance.now(),
      job = new AbortController(),
      { signal } = job;
    const key = JSON.stringify(initial.current);
    const delay = window.setTimeout(() => setPhase("delay"), 3000);
    const late = window.setTimeout(() => setPhase("late"), 10000);
    let finish: number | undefined;
    const stop = () => {
      clearTimeout(delay);
      clearTimeout(late);
    };
    // Each attempt draws into a private buffer so an obsolete request cannot paint over its successor.
    const buffer = document.createElement("canvas");
    buffer.width = target.width;
    buffer.height = target.height;
    prepare(buffer, initial.current, store.current.get(key), signal)
      .then((png) => {
        if (signal.aborted) return;
        stop();
        const ctx = target.getContext("2d");
        if (!ctx) throw Error();
        ctx.drawImage(buffer, 0, 0);
        store.current.remember(key, png);
        const ms = revealDuration(
          performance.now() - start,
          matchMedia("(prefers-reduced-motion: reduce)").matches,
        );
        if (!ms) {
          ready(png);
          return;
        }
        reveal(ms);
        finish = window.setTimeout(() => ready(png), ms);
      })
      .catch(() => {
        if (!signal.aborted) {
          stop();
          setPhase("error");
        }
      });
    return () => {
      job.abort();
      stop();
      clearTimeout(finish);
    };
  }, [attempt]);
  return {
    canvas,
    blob,
    duration,
    phase,
    attempt,
    retry() {
      reveal(null);
      setPhase("pending");
      next((n) => n + 1);
    },
  };
}
