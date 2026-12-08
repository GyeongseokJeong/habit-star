"use client";

import { Check, Sparkles, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { collectionArt, type ConstellationCollection } from "@/lib/constellation/collections";
import type { CollectionClaimResult } from "@/lib/constellation/collection-choice-policy";

/** The header and explicit confirmation stay visible while only the candidate
 * list scrolls. A single candidate needs no extra selection action. */
export function ConstellationAcquisitionDialog({ candidates, availableChoices, onClaim, onCancel, onResult }: {
  candidates: readonly ConstellationCollection[];
  availableChoices: number;
  onClaim: (id: string) => Promise<CollectionClaimResult["status"]>;
  onCancel: () => void;
  onResult: (status: CollectionClaimResult["status"], id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const titleId = useId(), termsId = useId();
  const [selected, setSelected] = useState<string | null>(() => candidates.length === 1 ? candidates[0].id : null);
  const initialSingle = useRef(candidates.length === 1 ? candidates[0].id : null);
  const candidate = candidates.find(item => item.id === selected);
  // A candidate disappearing after a concurrent claim must never silently
  // preselect a different artwork, even if only one option remains.
  const single = candidates.length === 1 && initialSingle.current === candidates[0].id;
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mounted = useRef(false);
  const [error, setError] = useState("");
  useEffect(() => {
    mounted.current = true;
    const previous = document.activeElement;
    const node = dialog.current;
    node?.showModal();
    heading.current?.focus({ preventScroll: true });
    return () => {
      mounted.current = false;
      node?.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  const portal = typeof document === "undefined" ? null : document.querySelector(".byeolharu") ?? document.body;
  if (!portal) return null;
  return createPortal(
    <dialog ref={dialog} className="byeolharu-confirm-dialog constellation-acquisition-dialog"
      aria-labelledby={titleId} aria-describedby={termsId} aria-busy={busy}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); if (!busyRef.current) onCancel(); }}
      onClick={event => { if (event.target === dialog.current && !busyRef.current) onCancel(); }}>
      <div className="constellation-acquisition-dialog-content">
        <header className="constellation-acquisition-dialog-header">
          <div>
            <h2 id={titleId} ref={heading} tabIndex={-1}>{single ? "새 컬렉션을 만날까요?" : "어떤 별자리를 만날까요?"}</h2>
            <p><Sparkles size={15} aria-hidden="true" /> 획득 가능 {availableChoices}회</p>
          </div>
          <button type="button" className="constellation-acquisition-close" aria-label="닫기" disabled={busy} onClick={onCancel}><X size={20} aria-hidden="true" /></button>
        </header>
        <div className="constellation-acquisition-options" role="group" aria-label="신규 컬렉션 선택">
          {candidates.map(item => {
            const art = collectionArt(item, 1);
            const isSelected = item.id === candidate?.id;
            const content = <>
              <img src={art.homeSrc} width={art.homeWidth} height={art.homeHeight} alt="" />
              <span className="constellation-acquisition-option-copy"><strong>{item.label}</strong>{item.description && <small>{item.description}</small>}</span>
              {!single && <span className="constellation-acquisition-radio" aria-hidden="true">{isSelected && <Check size={14} />}</span>}
            </>;
            return single
              ? <div key={item.id} className="constellation-acquisition-option is-single">{content}</div>
              : <button key={item.id} type="button" className="constellation-acquisition-option" aria-pressed={isSelected}
                disabled={busy} onClick={() => { setSelected(item.id); setError(""); }}>{content}</button>;
          })}
        </div>
        <footer className="constellation-acquisition-dialog-footer">
          <p id={termsId}>획득한 컬렉션은 영구 소장해요.<br />별빛은 차감되지 않아요.</p>
          {!candidates.length && <p role="status">현재 획득할 수 있는 컬렉션이 없어요.</p>}
          {error && <p role="alert" className="constellation-collection-error">{error}</p>}
          <button type="button" className="primary full" disabled={busy || !candidate || availableChoices < 1}
            onClick={() => {
              if (!candidate || availableChoices < 1 || busyRef.current) return;
              const id = candidate.id;
              busyRef.current = true; setBusy(true); setError("");
              void onClaim(id).then(status => { if (mounted.current) onResult(status, id); })
                .catch(error => {
                  if (mounted.current) setError(error instanceof Error && /network_unavailable|collection_sync_required/.test(error.message)
                    ? "연결과 기록 동기화를 확인한 후 다시 시도해 주세요."
                    : "획득을 확인하지 못했어요. 다시 시도해 주세요.");
                }).finally(() => { busyRef.current = false; if (mounted.current) setBusy(false); });
            }}>{busy ? "획득 확인 중…" : candidate ? candidate.label + " 획득하기" : "컬렉션을 선택해 주세요"}</button>
        </footer>
      </div>
    </dialog>, portal);
}
