"use client";

import { Check, ChevronRight, Sparkles } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ConstellationAcquisitionDialog } from "@/components/constellation-acquisition-dialog";
import { ConstellationCollectionAcquisition } from "@/components/constellation-collection-acquisition";
import { collectionArt, type ConstellationCollection } from "@/lib/constellation/collections";
import { getConstellationStage } from "@/lib/constellation/art";
import { collectionChoiceStatus, COLLECTION_FIRST_CHOICE_POINTS, COLLECTION_CHOICE_INTERVAL, type CollectionClaimResult } from "@/lib/constellation/collection-choice-policy";

function CollectionSymbol({ id, size = 17 }: { id: string; size?: number }) {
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
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths}</svg>;
}

export function ConstellationCollectionGallery({
  collections, collection, pointsByCollection, totalPoints, savedMilestone = 0, todayOwner, onChoose, disabled, storageUnavailable,
  availableCollections = [], ownedEarnedIds = [], onClaim, claimEnabled = true, selectedCollectionId = collection.id,
}: {
  collections: readonly ConstellationCollection[];
  collection: ConstellationCollection;
  pointsByCollection: Readonly<Record<string, number>>;
  totalPoints: number;
  savedMilestone?: number;
  todayOwner: string;
  onChoose: (id: string) => Promise<void>;
  disabled?: boolean;
  storageUnavailable?: boolean;
  availableCollections?: readonly ConstellationCollection[];
  ownedEarnedIds?: readonly string[];
  onClaim?: (id: string) => Promise<CollectionClaimResult["status"]>;
  claimEnabled?: boolean;
  selectedCollectionId?: string;
}) {
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState(false);
  const [acquisitionOpen, setAcquisitionOpen] = useState(false);
  const [acquiredId, setAcquiredId] = useState<string | null>(null);
  const [acquisitionNote, setAcquisitionNote] = useState("");
  const acquired = collections.find(item => item.id === acquiredId);
  const choice = collectionChoiceStatus({ highestCommittedPoints: Math.max(totalPoints, savedMilestone), ownedEarnedIds });
  const candidates = availableCollections.filter(item => !collections.some(owned => owned.id === item.id));
  const canAcquire = !disabled && claimEnabled && !!onClaim && choice.availableChoices > 0 && candidates.length > 0;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const next = choice.nextChoiceAt ?? COLLECTION_FIRST_CHOICE_POINTS;
  const previous = next === COLLECTION_FIRST_CHOICE_POINTS ? 0 : next - COLLECTION_CHOICE_INTERVAL;
  const progress = Math.max(0, Math.min(100, (totalPoints - previous) / (next - previous) * 100));
  const ownerLabel = collections.find(item => item.id === todayOwner)?.label;
  // Derive the pending artwork from the live stage and the owned catalog, not
  // the stage of a past gallery view or a cached preview of a future stage.
  const candidate = disabled || pendingId === selectedCollectionId
    ? undefined : collections.find(item => item.id === pendingId);
  const candidateArt = candidate ? collectionArt(candidate, getConstellationStage(pointsByCollection[candidate.id] ?? 0).stage) : undefined;
  useEffect(() => {
    if (pendingId && !candidate) setPendingId(null);
  }, [pendingId, candidate]);
  if (acquired) return <ConstellationCollectionAcquisition collection={acquired}
    busy={busy} error={error}
    onUse={() => {
      if (busyRef.current) return;
      busyRef.current = true; setBusy(true); setError(false);
      void onChoose(acquired.id).then(() => setAcquiredId(null)).catch(() => setError(true)).finally(() => {
        busyRef.current = false; setBusy(false);
      });
    }}
    onLater={() => { setAcquiredId(null); setError(false); requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true })); }} />;
  return (
    <section className="constellation-growth-view constellation-collection-gallery" aria-label="별빛 컬렉션 갤러리">
      <p className="constellation-collection-intro">컬렉션마다 별빛을 모아 성장해요.</p>
      <div className="constellation-total">
        <div className="constellation-total-line"><span><Sparkles size={16} aria-hidden="true" /> 전체 누적 별빛</span><strong>{totalPoints}점</strong></div>
        <div className="constellation-growth-track" role="progressbar" aria-label="다음 컬렉션 획득까지의 별빛"
          aria-valuemin={previous} aria-valuemax={next} aria-valuenow={Math.max(previous, Math.min(next, totalPoints))}>
          <span style={{ width: progress + "%" }} />
        </div>
        <div className="constellation-total-caption"><span>{choice.availableChoices > 0 ? "다음 획득 기회까지" : "다음 컬렉션 획득까지"}</span><strong>{Math.max(0, next - totalPoints)}점</strong></div>
      </div>
      {canAcquire && <button type="button" className="constellation-collection-entry constellation-claim-entry"
        aria-haspopup="dialog" onClick={() => { setAcquisitionNote(""); setAcquisitionOpen(true); }}>
        <Sparkles size={22} aria-hidden="true" />
        <span className="constellation-claim-entry-copy"><strong>새 컬렉션 획득하기</strong>
          <small>획득 기회 {choice.availableChoices}회 · 선택 가능 {candidates.length}개</small></span>
        <ChevronRight size={20} aria-hidden="true" />
      </button>}
      {acquisitionNote && <p role="status" className="constellation-collection-note">{acquisitionNote}</p>}
      {!collections.some(item => item.id === selectedCollectionId) &&
        <p role="status" className="constellation-collection-note">선택한 컬렉션을 보려면 최신 버전이 필요해요. 다른 소장 컬렉션은 사용할 수 있어요.</p>}
      <h3 ref={headingRef} tabIndex={-1} className="constellation-collection-heading">
        나의 컬렉션 <span>{collections.length}개 보유</span>
      </h3>
      <div className="constellation-collection-grid" role="group" aria-label="별빛 컬렉션 선택">
        {collections.map(item => {
          const points = pointsByCollection[item.id] ?? 0;
          const art = collectionArt(item, getConstellationStage(points).stage);
          const selected = item.id === selectedCollectionId;
          return (
            <button key={item.id} type="button" className="constellation-collection-tile"
              aria-label={item.label} aria-pressed={selected} aria-haspopup={selected ? undefined : "dialog"} disabled={disabled || busy}
              onClick={() => { if (!selected && !disabled && !busy) { setError(false); setPendingId(item.id); } }}>
              <img src={art.homeSrc} width={art.homeWidth} height={art.homeHeight} alt="" loading="lazy" />
              <span className="constellation-collection-tile-label">
                <span className="constellation-collection-name"><CollectionSymbol id={item.id} />{item.label}</span>
                {selected && <span className="constellation-collection-selected"><Check size={13} aria-hidden="true" />성장 중</span>}
              </span>
              <span className="constellation-tile-stage"><span>STAGE {art.stage}</span><strong>{points}점</strong></span>
            </button>
          );
        })}
      </div>
      {candidate && candidateArt && (
        <ConfirmDialog
          title={`${candidate.label}${candidate.id === "deer" ? "으로" : "로"} 변경할까요?`}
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
            <span className="constellation-change-stage">STAGE {candidateArt.stage}</span>
            <span className="constellation-change-copy">{collection.label}의 성장 기록은<br />그대로 남아요.</span>
            {todayOwner !== candidate.id && ownerLabel && todayOwner !== "" && (
              <span className="constellation-change-timing">오늘의 별빛은 {ownerLabel}에 쌓여요.<br /><strong>다음 오전 5시부터</strong> {candidate.label}에 쌓여요.</span>
            )}
            {error && <span className="constellation-collection-error" role="alert">저장하지 못했어요. 다시 시도해 주세요.</span>}
          </>}
          cancelLabel="취소"
          confirmLabel="변경하기"
          busy={busy}
          onCancel={() => setPendingId(null)}
          onConfirm={() => {
            if (busyRef.current) return;
            busyRef.current = true;
            setBusy(true);
            setError(false);
            void onChoose(candidate.id).then(() => setPendingId(null)).catch(() => setError(true)).finally(() => {
              busyRef.current = false;
              setBusy(false);
            });
          }}
        />
      )}
      {storageUnavailable && <p role="status" className="constellation-collection-note">컬렉션을 변경하지 못했어요. 다시 시도해 주세요.</p>}
      {acquisitionOpen && onClaim && <ConstellationAcquisitionDialog
        candidates={candidates}
        availableChoices={choice.availableChoices}
        onClaim={onClaim}
        onCancel={() => setAcquisitionOpen(false)}
        onResult={(status, id) => {
          setAcquisitionOpen(false);
          if (status === "claimed") { setAcquiredId(id); setError(false); }
          else {
            setAcquisitionNote(status === "already-owned" ? "이미 소장한 컬렉션이에요." :
              status === "no-choice" ? "획득 기회를 모두 사용했어요." : "현재 출시된 컬렉션이 아니에요.");
            requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
          }
        }} />}
    </section>
  );
}

// Preview only; initial selection never grants points or unlocks this stage.
const FIRST_CHOICE_PREVIEW_STAGE = 4;
const FIRST_CHOICE_DESCRIPTIONS: Record<string, string> = {
  deer: "고요한 별빛을 따라 한 걸음씩",
  whale: "드넓은 은하를 자유롭게 여행하며",
  worldtree: "작은 별빛에서 시작되는 큰 성장",
};

/** One explicit choice for a genuinely new guest; existing native back
 * handling leaves the required selection open instead of silently choosing. */
export function FirstCollectionDialog({ collections, onChoose, onRestore }: {
  collections: readonly ConstellationCollection[];
  onChoose: (id: string) => Promise<void>;
  onRestore: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const captionId = useId();
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState(false);
  const choice = collections.find(item => item.id === selected);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    titleRef.current?.focus({ preventScroll: true });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = overflow;
    };
  }, []);

  return (
    <dialog className="modal constellation-first-choice" ref={ref} aria-labelledby={titleId} aria-describedby={captionId}
      aria-busy={busy} onCancel={event => { event.preventDefault(); event.stopPropagation(); }}>
      <p className="constellation-first-eyebrow">✦ 첫 번째 별빛</p>
      <h2 id={titleId} ref={titleRef} tabIndex={-1}>나만의 별자리를 선택해요</h2>
      <p className="constellation-first-intro">매일의 작은 실천으로<br />나만의 별자리를 키워보세요.</p>
      <div className="constellation-first-options" role="group" aria-label="첫 별자리 선택">
        {collections.map(item => {
          const art = collectionArt(item, FIRST_CHOICE_PREVIEW_STAGE);
          const pressed = selected === item.id;
          return (
            <button key={item.id} type="button" aria-label={item.label} aria-pressed={pressed} disabled={busy}
              className="constellation-first-option" onClick={() => { setSelected(item.id); setError(false); }}>
              <img src={art.homeSrc} width={art.homeWidth} height={art.homeHeight} alt="" />
              <span className="constellation-first-copy">
                <span className="constellation-first-name"><CollectionSymbol id={item.id} size={24} />{item.label}</span>
                <span>{FIRST_CHOICE_DESCRIPTIONS[item.id]}</span>
              </span>
              <span className="constellation-first-radio" aria-hidden="true">{pressed && <Check size={13} />}</span>
            </button>
          );
        })}
      </div>
      <p id={captionId} className="constellation-first-caption">이미지는 성장한 모습의 예시예요.<br />처음에는 작은 별빛부터 시작해요.<br />모두 무료이며, 나중에 변경할 수 있어요.</p>
      {error && <p role="alert" className="constellation-collection-error">저장하지 못했어요. 다시 시도해 주세요.</p>}
      <button type="button" className="primary full constellation-first-start" disabled={!choice || busy}
        onClick={() => {
          if (!choice || busyRef.current) return;
          busyRef.current = true;
          setBusy(true);
          setError(false);
          void onChoose(choice.id).catch(() => setError(true)).finally(() => {
            busyRef.current = false;
            setBusy(false);
          });
        }}>{busy ? "저장 중…" : choice ? `${choice.label}${choice.id === "deer" ? "으로" : "로"} 시작하기` : "선택한 별자리로 시작하기"}</button>
      <button type="button" className="constellation-first-restore" disabled={busy} onClick={onRestore}>기존 기록 불러오기</button>
    </dialog>
  );
}
