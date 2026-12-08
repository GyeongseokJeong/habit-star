"use client";

import { Check, Lock, Sparkles } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { collectionArt, type ConstellationCollection } from "@/lib/constellation/collections";
import type { ConstellationStageNumber } from "@/lib/constellation/art";

/**
 * Availability is supplied by the ownership policy, not inferred from a
 * artwork manifest or the currently selected device preference.
 * Today all three approved collections are freely available.
 */
export type LockedCollection = {
  id: string;
  label: string;
  requiredPoints: number;
};

function CollectionSymbol({ id }: { id: string }) {
  let paths: ReactNode;
  switch (id) {
    case "deer":
      paths = <path d="M12 21v-7M8 10l4 4 4-4M8 10 5 7 4 3M8 10 8 5M5 7 2 6M16 10l3-3 1-4M16 10V5M19 7l3-1M8 16l4 2 4-2" />;
      break;
    case "whale":
      paths = <path d="M12 18c-4 0-5-2-5-5C3 13 2 9 2 5c4 1 7 3 10 7 3-4 6-6 10-7 0 4-1 8-5 8 0 3-1 5-5 5ZM12 18v3" />;
      break;
    case "worldtree":
      paths = <><path d="M12 22V3M12 7 7 4M12 10l5-4M12 13 5 8M12 16l7-5M12 19l-6-4M12 22l-4-2m4 2 4-2" /><circle cx="12" cy="3" r="1" /></>;
      break;
    default:
      return <Sparkles size={17} strokeWidth={1.5} aria-hidden="true" />;
  }
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths}</svg>;
}

export function ConstellationCollectionGallery({
  collections, collection, stage, points, onChoose, disabled, storageUnavailable,
  lockedCollections = [],
}: {
  collections: readonly ConstellationCollection[];
  collection: ConstellationCollection;
  stage: ConstellationStageNumber;
  points: number;
  onChoose: (id: string) => void;
  disabled?: boolean;
  storageUnavailable?: boolean;
  lockedCollections?: readonly LockedCollection[];
}) {
  const [pendingId, setPendingId] = useState<string | null>(null);
  // Derive the pending artwork from the live stage and the owned catalog, not
  // the stage of a past gallery view or a cached preview of a future stage.
  const candidate = disabled || pendingId === collection.id
    ? undefined : collections.find(item => item.id === pendingId);
  const candidateArt = candidate ? collectionArt(candidate, stage) : undefined;
  useEffect(() => {
    if (pendingId && !candidate) setPendingId(null);
  }, [pendingId, candidate]);
  // A released collection must not appear in both sections.
  const locked = lockedCollections.filter(item =>
    !collections.some(owned => owned.id === item.id) &&
    Number.isFinite(item.requiredPoints) && item.requiredPoints > 0,
  );
  return (
    <section className="constellation-growth-view constellation-collection-gallery" aria-label="별빛 컬렉션 갤러리">
      <p className="constellation-collection-intro">모은 별빛은 모든 컬렉션에서 이어져요.</p>
      <h3 className="constellation-collection-heading">
        나의 컬렉션 <span>{collections.length}개 보유</span>
      </h3>
      <div className="constellation-collection-grid" role="group" aria-label="별빛 컬렉션 선택">
        {collections.map(item => {
          const art = collectionArt(item, stage);
          const selected = item.id === collection.id;
          return (
            <button key={item.id} type="button" className="constellation-collection-tile"
              aria-label={item.label} aria-pressed={selected} aria-haspopup={selected ? undefined : "dialog"} disabled={disabled}
              onClick={() => { if (!selected && !disabled) setPendingId(item.id); }}>
              <img src={art.homeSrc} width={art.homeWidth} height={art.homeHeight} alt="" loading="lazy" />
              <span className="constellation-collection-tile-label">
                <span className="constellation-collection-name"><CollectionSymbol id={item.id} />{item.label}</span>
                {selected && <span className="constellation-collection-selected"><Check size={13} aria-hidden="true" />사용 중</span>}
              </span>
            </button>
          );
        })}
      </div>
      {candidate && candidateArt && (
        <ConfirmDialog
          title="컬렉션을 변경할까요?"
          icon="none"
          layout="side-by-side"
          primaryAction="confirm"
          confirmTone="neutral"
          initialFocus="heading"
          preview={
            <div className="constellation-change-art">
              <img src={candidateArt.homeSrc} width={candidateArt.homeWidth} height={candidateArt.homeHeight} alt="" />
            </div>
          }
          description={<>
            <span className="constellation-change-path">{collection.label} <span>→</span> <strong>{candidate.label}</strong></span>
            <span className="constellation-change-copy">지금까지 모은 별빛과 성장 단계는 그대로 유지돼요.</span>
          </>}
          cancelLabel="취소"
          confirmLabel="변경하기"
          onCancel={() => setPendingId(null)}
          onConfirm={() => {
            setPendingId(null);
            onChoose(candidate.id);
          }}
        />
      )}
      {storageUnavailable && <p role="status" className="constellation-collection-note">이 기기에 선택을 저장하지 못했어요. 이번 실행에만 적용돼요.</p>}
      {locked.length > 0 && (
        <section className="constellation-collection-upcoming" aria-label="앞으로 만날 컬렉션">
          <h3 className="constellation-collection-heading">앞으로 만날 컬렉션</h3>
          {locked.map(item => {
            const progress = Math.max(0, Math.min(points, item.requiredPoints));
            return (
              <div key={item.id} className="constellation-collection-locked">
                <span className="constellation-collection-mystery" aria-hidden="true"><Sparkles size={25} strokeWidth={1.4} /></span>
                <div className="constellation-collection-locked-copy">
                  <div className="constellation-collection-locked-title"><strong>{item.label}</strong><span><Lock size={14} aria-hidden="true" />미획득</span></div>
                  <div className="constellation-collection-locked-score"><span>누적 별빛</span><span>{progress} / {item.requiredPoints}점</span></div>
                  <div className="constellation-growth-track" role="progressbar" aria-label={item.label + " 획득까지의 별빛"} aria-valuemin={0} aria-valuemax={item.requiredPoints} aria-valuenow={progress}>
                    <span style={{ width: progress / item.requiredPoints * 100 + "%" }} />
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}
    </section>
  );
}
