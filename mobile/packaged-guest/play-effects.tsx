import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, ShoppingBag } from "lucide-react";
import { effects, basicEffect, type EffectId, type EffectStore } from "../../components/practice-effect";
import { watchPlayResume } from "../../lib/insights/plus";

type PaidId = Exclude<EffectId, "basic">;
type Item = {
  state: "owned" | "offline" | "ready" | "invalid" | "pending" | "confirming" | "disabled" | "unavailable";
  price: string;
};
export type EffectInventory = {
  mode: "internal" | "restore" | "off";
  result: "complete" | "changed" | "cancelled" | "unavailable" | "disabled";
  items: Partial<Record<PaidId, Item>>;
};
export type EffectsBridge = {
  status(): Promise<EffectInventory>;
  buy(options: { id: PaidId; price: string }): Promise<EffectInventory>;
};
const ids = (Object.keys(effects) as EffectId[]).filter((key): key is PaidId => key !== "basic");
const preference = "byeolharu_play_effect_v1";
function selected(): EffectId {
  try {
    const key = localStorage.getItem(preference);
    return ids.find((id) => id === key) ?? "basic";
  } catch {
    return "basic";
  }
}

// A UI preference can never give an entitlement. No token or receipt is stored in WebView.
export function effectAccess(snapshot: EffectInventory | undefined, selection: EffectId) {
  const owned: EffectId[] = ["basic"];
  const enabled = snapshot?.mode === "internal" || snapshot?.mode === "restore";
  const price = (id: PaidId) => {
    const item = snapshot?.items[id];
    return snapshot?.mode === "internal" && item?.state === "ready" && item.price?.trim() ? item.price : "";
  };
  if (enabled) {
    for (const id of ids) {
      const state = snapshot.items[id]?.state;
      if (state === "owned" || state === "offline") owned.push(id);
    }
  }
  return { owned, active: owned.includes(selection) ? { id: selection } : basicEffect, price };
}

const retry = "Google Play 연결을 확인한 뒤 다시 시도해 주세요.";
const baseHelp = "홈 카드와 습관 체크에 적용돼요";
const purchaseHelp = "1회 결제 · 내부 테스트는 테스트 카드만 사용하세요";

export function usePlayEffects(bridge?: EffectsBridge): EffectStore | undefined {
  const [snapshot, setSnapshot] = useState<EffectInventory>();
  const [selection, select] = useState<EffectId>(selected);
  const [busy, setBusy] = useState(true);
  const [notice, notify] = useState<{ id?: EffectId; text: string }>({ text: "" });
  const lock = useRef(false);
  const refreshAfter = useRef(false);
  const sync = useCallback(
    async (reason: "startup" | "restore" | "resume" | { id: PaidId; price: string }) => {
      if (!bridge) return;
      if (lock.current) {
        if (reason === "resume") refreshAfter.current = true;
        return;
      }
      lock.current = true;
      setBusy(true);
      const request = typeof reason === "object" ? reason : undefined;
      if (reason !== "resume") notify({ text: "" });
      try {
        const next = request ? await bridge.buy(request) : await bridge.status();
        setSnapshot(next);
        const current = selected();
        if (
          current !== "basic" &&
          ["ready", "invalid", "disabled", "pending"].includes(next.items[current]?.state ?? "")
        ) {
          select("basic");
          try {
            localStorage.removeItem(preference);
          } catch {
            /* still require verification */
          }
        }
        if (request) {
          const state = next.items[request.id]?.state;
          const text =
            state === "owned"
              ? "내 효과에 담았어요. 홈에 적용해 보세요."
              : next.result === "changed"
                ? "가격이 변경됐어요. 새 가격을 확인해 주세요."
                : next.result === "cancelled"
                  ? "구매를 취소했어요."
                  : next.result === "unavailable" || state === "ready"
                    ? retry
                    : "";
          notify({ id: request.id, text });
        } else if (reason === "restore") {
          const count = effectAccess(next, "basic").owned.length - 1;
          const states = ids.map((id) => next.items[id]?.state);
          const text =
            next.result === "unavailable" || states.includes("offline")
              ? retry
              : states.includes("confirming") || states.includes("pending")
                ? "처리 중인 결제가 있어요. 잠시 후 다시 확인해 주세요."
                : states.includes("invalid") || states.includes("unavailable")
                  ? "일부 상품을 확인하지 못했어요. 다시 시도해 주세요."
                  : count
                    ? "구매한 효과 " + count + "개를 확인했어요."
                    : "이 계정에 복원할 효과가 없어요.";
          notify({ text });
        }
      } catch {
        // No bridge response must not prolong an old paid state indefinitely.
        setSnapshot(undefined);
        notify({ id: request?.id, text: retry });
      } finally {
        lock.current = false;
        setBusy(false);
        if (refreshAfter.current) {
          refreshAfter.current = false;
          void sync("resume");
        }
      }
    },
    [bridge],
  );
  useEffect(() => {
    if (!bridge) return;
    void sync("startup");
    const refresh = () => void sync("resume");
    const stop = watchPlayResume(window, refresh);
    window.addEventListener("online", refresh);
    return () => {
      refreshAfter.current = false;
      stop();
      window.removeEventListener("online", refresh);
    };
  }, [bridge, sync]);
  useEffect(() => {
    if (!bridge || !snapshot || busy) return;
    const states = Object.values(snapshot.items);
    const confirming = states.some((item) => item.state === "confirming");
    if (!confirming && !states.some((item) => item.state === "pending")) return;
    const timer = window.setTimeout(
      () => {
        if (!document.hidden) void sync("resume");
      },
      confirming ? 15000 : 60000,
    );
    return () => clearTimeout(timer);
  }, [snapshot, busy, sync, bridge]);

  if (!bridge || snapshot?.mode === "off") return undefined;
  const { owned, active, price } = effectAccess(snapshot, selection);
  function label(id: EffectId) {
    if (id === "basic") return "기본 제공";
    if (!snapshot && busy) return "확인 중";
    switch (snapshot?.items[id]?.state) {
      case "pending":
        return "승인 대기";
      case "confirming":
        return "구매 확인 중";
      case "disabled":
        return "판매 중지";
      case "invalid":
        return "확인 필요";
      default:
        return price(id) || "판매 준비 중";
    }
  }
  function help(id: EffectId) {
    if (busy) return "Google Play에서 확인하고 있어요.";
    if (id === "basic") return (notice.id === id && notice.text) || baseHelp;
    const state = snapshot?.items[id]?.state;
    if (state === "offline") return "오프라인이에요. 연결되면 구매 내역을 다시 확인해요.";
    if (state === "pending") return "결제 승인 후 내 효과에 추가돼요.";
    if (state === "confirming") return "구매를 확인하고 있어요. 다시 결제할 필요가 없어요.";
    if (state === "invalid") return "구매 내역을 확인할 수 없어요. Play 계정을 확인해 주세요.";
    if (notice.id === id && notice.text && (owned.includes(id) || state === "ready")) return notice.text;
    if (owned.includes(id)) return baseHelp;
    if (state === "disabled") return "지금은 구매 복원만 가능해요.";
    return price(id) ? purchaseHelp : retry;
  }
  return {
    owned,
    active,
    play: {
      busy,
      label,
      help,
      restore: () => void sync("restore"),
      restoreNotice: notice.id === undefined ? notice.text : "",
    },
    action({ id }, onApplied) {
      const name = effects[id].name;
      const amount = id !== "basic" ? price(id) : "";
      const apply = owned.includes(id);
      const blocked =
        id !== "basic" && ["pending", "confirming", "disabled"].includes(snapshot?.items[id]?.state ?? "");
      return (
        <div className="fx-checkout">
          <button
            type="button"
            className="store-buy"
            aria-describedby="effect-action-help"
            disabled={busy || blocked}
            onClick={(event) => {
              if (event.detail > 1 || lock.current) return;
              if (apply) {
                try {
                  localStorage.setItem(preference, id);
                } catch {
                  notify({ id, text: "저장할 공간을 확인한 뒤 다시 시도해 주세요." });
                  return;
                }
                select(id);
                notify({ id, text: name + " 효과를 홈에 적용했어요." });
                onApplied();
              } else if (id !== "basic" && amount) {
                void sync({ id, price: amount });
              } else {
                void sync("restore");
              }
            }}
          >
            {apply ? <Check size={18} aria-hidden /> : amount ? <ShoppingBag size={18} aria-hidden /> : null}
            {busy
              ? "확인 중…"
              : apply
                ? name + " 홈에 적용하기"
                : amount
                  ? name + " · " + amount + " 구매하기"
                  : blocked
                    ? label(id)
                    : "다시 확인하기"}
          </button>
        </div>
      );
    },
  };
}
