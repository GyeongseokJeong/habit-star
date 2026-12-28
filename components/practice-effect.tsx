import React, { createContext, useContext } from "react";

export const effects = {
  basic: { name: "기본 별빛", description: "무료" },
  rain: { name: "별빛 비", description: "살며시 내려앉는 작은 별" },
  meteor: { name: "유성우", description: "길게 번지는 금빛 꼬리" },
  petals: { name: "꽃잎 바람", description: "살랑이며 흩날리는 꽃잎" },
  aurora: { name: "오로라 물결", description: "천천히 퍼지는 푸른 빛" },
} as const;
export type EffectId = keyof typeof effects;
export const strengths = ["은은하게", "보통", "풍성하게"] as const;
export type EffectChoice = { id: EffectId; strength: (typeof strengths)[number] };
export const basicEffect: EffectChoice = { id: "basic", strength: "보통" };
export const PracticeEffect = createContext<EffectChoice>(basicEffect);

// The production store can preview visuals but never receives this capability.
export type EffectTrial = {
  owned: readonly EffectId[];
  active: EffectChoice;
  action: (choice: EffectChoice, onApplied: () => void) => React.ReactNode;
};

const positions = [
  [74, 22],
  [46, 43],
  [88, 70],
  [57, 82],
  [91, 31],
  [64, 55],
  [37, 14],
  [77, 78],
  [53, 27],
];

// A fixed, small particle set keeps the card stable across clock ticks and saves.
export function EffectLayer({ burst = false }: { burst?: boolean }) {
  const { id, strength } = useContext(PracticeEffect);
  if (id === "basic") return null;
  const level = strengths.indexOf(strength);
  const count = id === "aurora" ? 2 + level : 3 + level * (burst ? 2 : 3);
  return (
    <i
      key={id + strength}
      aria-hidden="true"
      className={burst ? "fx-burst" : "fx-sky"}
      data-effect={id}
      data-strength={strength}
      style={{ opacity: [0.55, 0.8, 1][level] }}
    >
      {positions.slice(0, count).map(([x, y], i) => (
        <i
          key={i}
          style={{
            left: (burst ? 10 + ((i * 37) % 75) : x) + "%",
            top: (burst ? 15 + ((i * 29) % 70) : y) + "%",
            animationDelay: (burst ? i * 30 : -(i * 1370 + 630)) + "ms",
          }}
        />
      ))}
    </i>
  );
}
