"use client";

import { Check, ChevronRight } from "lucide-react";
import { collectionArt, type ConstellationCollection } from "@/lib/constellation/collections";

/**
 * Presentation only: render after a real, persisted acquisition event.
 * A first encounter uses Stage 1 art, never the user's current/max Stage.
 * The owning flow decides when to present once and applies the preference
 * only after a deliberate "use" action. It does not modify earned points.
 */
export function ConstellationCollectionAcquisition({
  collection, onUse, onLater,
}: {
  collection: ConstellationCollection;
  onUse: () => void;
  onLater: () => void;
}) {
  const artwork = collectionArt(collection, 1);
  return (
    <section className="constellation-growth-view constellation-collection-acquisition" aria-label="새로운 컬렉션 획득">
      <p className="constellation-acquisition-kicker">새로운 별빛</p>
      <h3>새로운 세계를 만났어요!</h3>
      <div className="constellation-acquisition-art">
        <img src={artwork.src} width={artwork.width} height={artwork.height} alt={collection.label + "의 첫 모습"} />
        <span className="constellation-acquisition-earned"><Check size={15} aria-hidden="true" />획득 완료</span>
      </div>
      <p className="constellation-acquisition-name">{collection.label}</p>
      <p className="constellation-acquisition-caption">당신이 모아온 작은 실천이<br />새로운 세계를 밝혔어요.</p>
      <button type="button" className="constellation-acquisition-use" onClick={onUse}>새 컬렉션 사용하기 <ChevronRight size={19} aria-hidden="true" /></button>
      <button type="button" className="constellation-acquisition-later" onClick={onLater}>나중에</button>
    </section>
  );
}
