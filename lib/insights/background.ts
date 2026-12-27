import { links, type Series, type Link } from "./engine";
// Cache only inputs stripped of habit names/memos and resulting IDs. Never persist history.
let cache: { owner: string; items: Map<string, Link[]> } | undefined;
export function background(
  owner: string,
  rows: Series[],
  done: (result: Link[]) => void,
  onError: () => void,
) {
  const data = rows.map(({ id, values, changed, inferred }) => ({
    id,
    values,
    changed,
    inferred,
  }));
  if (!cache || cache.owner !== owner) cache = { owner, items: new Map() };
  const items = cache.items,
    signature = JSON.stringify(data),
    hit = items.get(signature);
  if (hit) {
    done(hit);
    return () => {};
  }
  let active = true,
    worker: Worker | undefined,
    timer: number | undefined;
  function accept(matches: Link[]) {
    if (!active) return;
    items.set(signature, matches);
    if (items.size > 4) items.delete(items.keys().next().value!);
    done(matches);
    worker?.terminate();
  }
  function fallback() {
    if (!active) return;
    worker?.terminate();
    timer = window.setTimeout(() => {
      if (active)
        try {
          accept(links(data));
        } catch {
          onError();
        }
    }, 10);
  }
  if (process.env.NEXT_PUBLIC_ANDROID_PACKAGED_GUEST === "true") {
    try {
      worker = new Worker("/insights-worker.js");
      worker.onmessage = (e) => accept(e.data);
      worker.onerror = fallback;
      worker.postMessage(data);
    } catch {
      fallback();
    }
  } else fallback();
  return () => {
    active = false;
    window.clearTimeout(timer);
    worker?.terminate();
  };
}
