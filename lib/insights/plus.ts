import { useCallback, useEffect, useRef, useState } from "react";

export type PlayReceipt = {
  owned: boolean;
  state:
    | "ready"
    | "owned"
    | "pending"
    | "cancelled"
    | "unavailable"
    | "invalid"
    | "disabled";
  start: number;
  installed: number;
  price: string;
};
export type PlusBridge = {
  status(): Promise<PlayReceipt>;
  buy(): Promise<PlayReceipt>;
};
export function access(receipt: PlayReceipt | undefined, joined?: string) {
  const start = receipt?.start ?? 0;
  const first = joined === undefined ? receipt?.installed : Date.parse(joined);
  const legacy = !!(start && first && first > 0 && first < start);
  const paid = !!(
    start &&
    receipt?.owned &&
    ["owned", "unavailable"].includes(receipt.state)
  );
  const limited = !!(start && first && first >= start && !paid);
  return {
    paid,
    legacy,
    limited,
    canBuy: !!(start && !paid && receipt?.state === "ready" && receipt.price),
  };
}
// Keep the store browsable without starting sales or the registration cap.
// A future release must opt in here AND provision the native Play policy.
const SALES_ENABLED = false;
export function storeAccess(receipt?: PlayReceipt, joined?: string) {
  const policy = access(receipt, joined);
  return {
    ...policy,
    limited: SALES_ENABLED && policy.limited,
    canBuy: SALES_ENABLED && policy.canBuy && !!receipt?.price.trim(),
  };
}

export const FREE_HABIT_LIMIT = 5;

export function activeCount(
  habits: { id: string }[],
  weekly: { habit: string }[],
) {
  return new Set([...habits.map((h) => h.id), ...weekly.map((w) => w.habit)])
    .size;
}
export function atCapacity(
  limited: boolean,
  habits: { id: string }[],
  weekly: { habit: string }[],
) {
  return limited && activeCount(habits, weekly) >= FREE_HABIT_LIMIT;
}
const messages = {
  disabled: "Google Play 출시 준비 중이에요.",
  pending: "결제 대기 중이에요. 승인 후 다시 확인해 주세요.",
  cancelled: "구매를 취소했어요. 기존 기록은 그대로예요.",
  unavailable: "Google Play에 연결할 수 없어요. 잠시 후 다시 확인해 주세요.",
  invalid: "구매 정보를 확인할 수 없어요. Play 계정을 확인해 주세요.",
  owned: "별하루 플러스를 이용할 수 있어요.",
  ready: "이 Google Play 계정에 복원할 구매가 없어요.",
};
// The packaged shell coalesces appStateChange and visibilitychange.
export function watchPlayResume(host: EventTarget, refresh: () => void) {
  host.addEventListener("byeolharu:native-resume", refresh);
  return () => host.removeEventListener("byeolharu:native-resume", refresh);
}
export function usePlus(bridge?: PlusBridge, joined?: string) {
  const [receipt, set] = useState<PlayReceipt>();
  const [notice, say] = useState("");
  const [busy, wait] = useState(false);
  const lock = useRef(false);
  const sync = useCallback(
    async (action: "silent" | "restore" | "buy") => {
      if (!bridge || lock.current) return;
      lock.current = true;
      wait(true);
      if (action !== "silent") say("");
      try {
        const next = await (action === "buy" ? bridge.buy() : bridge.status());
        // A cancelled checkout keeps its freshly fetched offer available for retry.
        set(
          next.state === "cancelled" && next.price
            ? { ...next, state: "ready" }
            : next,
        );
        say(action === "silent" ? "" : messages[next.state]);
      } catch {
        say(messages.unavailable);
      } finally {
        lock.current = false;
        wait(false);
      }
    },
    [bridge],
  );
  useEffect(() => {
    if (!bridge) return;
    const refresh = () => {
      void sync("silent");
    };
    refresh();
    return watchPlayResume(window, refresh);
  }, [sync, bridge]);
  const policy = storeAccess(receipt, joined);
  return {
    ...policy,
    playState: receipt?.state,
    busy,
    checking: SALES_ENABLED && !!bridge && !receipt && busy,
    price: receipt?.price,
    notice:
      notice ||
      (!bridge
        ? "Android 앱에서 구매 내역을 확인할 수 있어요."
        : receipt && receipt.state !== "ready"
          ? messages[receipt.state]
          : ""),
    restore: bridge ? () => sync("restore") : undefined,
    buy: () => {
      if (policy.canBuy) void sync("buy");
    },
  };
}
export type Plus = Omit<ReturnType<typeof usePlus>, "playState"> & {
  playState?: PlayReceipt["state"];
};
