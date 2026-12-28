import React, { useReducer } from "react";
import {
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
    action(choice, onApplied) {
      const owned = state.owned.includes(choice.id);
      return (
        <div className="fx-checkout" data-qa-effects="effect-trial-v1">
          <p>QA 체험 · 실제 결제 없이 앱을 종료할 때까지 유지돼요.</p>
          {owned ? (
            <button
              type="button"
              className="store-buy"
              onClick={() => {
                dispatch({ type: "apply", choice });
                onApplied();
              }}
            >
              홈에 적용하기
            </button>
          ) : (
            <button
              type="button"
              className="store-buy"
              onClick={() => dispatch({ type: "buy", id: choice.id })}
            >
              900원 구매 체험 · 결제 없음
            </button>
          )}
        </div>
      );
    },
  };
}
