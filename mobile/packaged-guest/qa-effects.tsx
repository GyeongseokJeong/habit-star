import { Check, ShoppingBag } from "lucide-react";
import React, { useReducer } from "react";
import {
  effects,
  basicEffect,
  type EffectChoice,
  type EffectId,
  type EffectTrial,
} from "../../components/practice-effect";

// QA/Debug only. Keep the trial in memory, independent of Play, Plus and habit storage.
type Trial = { owned: readonly EffectId[]; active: EffectChoice };
export const initialTrial: Trial = { owned: ["basic"], active: basicEffect };
type Action = { type: "buy"; id: EffectId } | { type: "apply"; choice: EffectChoice };

export function updateTrial(state: Trial, action: Action): Trial {
  if (action.type === "buy") {
    if (state.owned.includes(action.id)) return state;
    return { ...state, owned: [...state.owned, action.id] };
  }
  if (!state.owned.includes(action.choice.id)) return state;
  return { ...state, active: action.choice };
}

export function useEffectTrial(): EffectTrial {
  const [state, dispatch] = useReducer(updateTrial, initialTrial);
  return {
    ...state,
    action(choice, onApplied, onBought) {
      const owned = state.owned.includes(choice.id);
      return (
        <div className="fx-checkout" data-qa-effects="effect-trial-v1">
          {owned ? (
            <button
              type="button"
              className="store-buy"
              aria-describedby="effect-action-help"
              onClick={(event) => {
                if (event.detail > 1) return;
                dispatch({ type: "apply", choice });
                onApplied();
              }}
            >
              <Check size={18} aria-hidden="true" />
              {effects[choice.id].name} 홈에 적용하기
            </button>
          ) : (
            <button
              type="button"
              className="store-buy"
              aria-describedby="effect-action-help"
              onClick={() => {
                dispatch({ type: "buy", id: choice.id });
                onBought();
              }}
            >
              <ShoppingBag size={18} aria-hidden="true" />
              {effects[choice.id].name} · 900원 구매 체험
            </button>
          )}
        </div>
      );
    },
  };
}
