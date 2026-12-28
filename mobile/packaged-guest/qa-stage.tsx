import React, { useState } from "react";
import { createPortal } from "react-dom";
import { StageCelebration } from "../../components/stage-celebration";
import { StageSeal } from "../../components/stage-seal";
import {
  BASE_COLLECTIONS,
  collectionArt,
} from "../../lib/constellation/collections";

const stages = [2, 3, 4, 5, 6] as const;

// The trial intentionally takes no app, record, or persistence callbacks.
export function StageTrial() {
  const [collection, select] = useState(BASE_COLLECTIONS[0]);
  const [stage, choose] = useState<(typeof stages)[number]>(6);
  const [playing, play] = useState(false);
  const art = collectionArt(collection, stage);
  return (
    <details data-qa-stage="stage-trial-v1">
      <summary style={{ paddingBlock: 12, fontWeight: 700 }}>
        스테이지 상승 체험
      </summary>
      <div className="in-segments" role="group" aria-label="체험할 별자리">
        {BASE_COLLECTIONS.map((item) => (
          <button
            type="button"
            key={item.id}
            aria-pressed={item === collection}
            onClick={() => select(item)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div
        className="in-segments"
        role="group"
        aria-label="도달 단계"
        style={{ gridTemplateColumns: "repeat(5,1fr)" }}
      >
        {stages.map((n) => (
          <button
            type="button"
            key={n}
            aria-pressed={stage === n}
            onClick={() => choose(n)}
          >
            {n}단계
          </button>
        ))}
      </div>
      <div
        style={{
          position: "relative",
          aspectRatio: "39 / 17",
          borderRadius: 16,
          overflow: "hidden",
          marginBlock: 8,
          border: stage === 6 ? "1px solid #e4bf7a" : "none",
        }}
      >
        <img
          alt={collection.label + " " + stage + "단계 홈 원화"}
          src={art.homeSrc}
          style={{ width: "100%", height: "100%" }}
        />
        {stage === 6 && <StageSeal collectionId={collection.id} />}
      </div>
      <button type="button" className="in-cta" onClick={() => play(true)}>
        {stage}단계 축하 보기 · 저장 안 됨
      </button>
      {playing &&
        createPortal(
          <StageCelebration
            preview
            collection={collection}
            stage={stage}
            onClose={() => play(false)}
          />,
          document.body,
        )}
    </details>
  );
}
