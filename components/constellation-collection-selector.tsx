"use client";

import { Check } from "lucide-react";
import type { ConstellationCollection } from "@/lib/constellation/collections";

export function ConstellationCollectionSelector({
  collections, collection, onChoose, disabled, storageUnavailable,
}: {
  collections: readonly ConstellationCollection[];
  collection: ConstellationCollection;
  onChoose: (id: string) => void;
  disabled?: boolean;
  storageUnavailable?: boolean;
}) {
  // Do not render a non-functional selector when only the classic collection is approved.
  if (collections.length < 2) return null;
  return (
    <section className="constellation-collection-selector" aria-label="별빛 컬렉션">
      <p className="constellation-collection-label">별빛 컬렉션</p>
      <div className="constellation-collection-options" role="group" aria-label="별빛 컬렉션 선택">
        {collections.map((item) => (
          <button key={item.id} type="button" aria-pressed={item.id === collection.id}
            disabled={disabled} onClick={() => onChoose(item.id)}>
            <span>{item.label}</span>
            {item.id === collection.id && <Check size={16} aria-hidden="true" />}
          </button>
        ))}
      </div>
      {storageUnavailable && <p role="status" className="constellation-collection-note">이 기기에 선택을 저장하지 못했어요. 이번 실행에만 적용돼요.</p>}
    </section>
  );
}
