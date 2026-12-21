"use client";

import { useEffect, useId, useState } from "react";
import { loadingPhaseLabel, type StartupLoadingView, type SyncProgressPhase } from "@/lib/habits/starlight-loading";

const LONG_WAIT_MS = 8000;
const recovery = {
  offline: { title: "인터넷 연결을 기다리고 있어요", note: "처음 가져오는 회원 기록은 인터넷 연결이 필요해요. 연결되면 다시 시도해 주세요.", action: "records" },
  retry: { title: "기록을 불러오지 못했어요", note: "연결 상태를 확인하고 다시 시도해 주세요. 이미 이 기기에 저장된 기록은 유지돼요.", action: "retry" },
  auth: { title: "로그인 확인이 필요해요", note: "기존 기록에 접근하려면 인터넷에 연결한 뒤 계정을 다시 확인해 주세요.", action: "login" },
  storage: { title: "기기 기록을 확인해 주세요", note: "데이터 관리에서 저장 상태를 확인할 수 있어요.", action: "records" },
} as const;

// Same outline, proportions and clipped facets as the approved Android launch
// drawable (byeolharu_launch_stars.xml), cropped to the small in-app mark.
const STAR_OUTLINE = "M-1.5,-101 Q0,-105 1.5,-101 C13,-57 35,-23 90,-2 Q94,0 90,2 C35,23 13,57 1.5,101 Q0,105 -1.5,101 C-13,57 -35,23 -90,2 Q-94,0 -90,-2 C-35,-23 -13,-57 -1.5,-101 Z";

function StarlightMark() {
  // Full and embedded loaders can coexist. Their SVG paint servers must not collide.
  const id = useId();
  const gold = id + "-gold";
  const facet = id + "-facet";
  const clip = id + "-clip";
  return (
    <svg className="starlight-loading-mark" viewBox="30 29 46 49" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gold} gradientUnits="userSpaceOnUse" x1="-59" y1="-103" x2="44" y2="103">
          <stop offset="0" className="starlight-mark-highlight" />
          <stop offset=".43" className="starlight-mark-gold" />
          <stop offset="1" className="starlight-mark-shadow" />
        </linearGradient>
        <linearGradient id={facet} gradientUnits="userSpaceOnUse" x1="-44" y1="-120" x2="44" y2="8">
          <stop offset="0" className="starlight-mark-gold" />
          <stop offset="1" className="starlight-mark-highlight" />
        </linearGradient>
        <clipPath id={clip}><path d={STAR_OUTLINE} /></clipPath>
      </defs>
      <g transform="translate(52.8 54) scale(.219)">
        <path d={STAR_OUTLINE} fill={`url(#${gold})`} />
        <g clipPath={`url(#${clip})`}>
          <path d="M-110,-120 H110 V2 C60,-15 25,-14 0,0 C-25,12 -65,12 -110,0 Z" fill={`url(#${facet})`} fillOpacity=".84" />
          <path d="M-110,0 C-62,13 -25,12 0,0 C-10,26 -4,66 0,115 H-110 Z" className="starlight-mark-facet" fillOpacity=".5" />
        </g>
      </g>
      <g transform="translate(67.45 37) scale(.05037)">
        <path d={STAR_OUTLINE} fill={`url(#${gold})`} />
      </g>
    </svg>
  );
}

function StarlightTrack({ label }: { label: string }) {
  return (
    <div className="starlight-track" role="progressbar" aria-label={label}>
      <span className="starlight-track-comet" aria-hidden="true">
        <svg viewBox="-96 -106 192 212" width="13" height="14" focusable="false"><path d={STAR_OUTLINE} fill="currentColor" /></svg>
      </span>
    </div>
  );
}

export function StarlightLoading({ view, onRetry, onLogin, onRecords, onAccount, embedded = false }: {
  view: Exclude<StartupLoadingView, { kind: "ready" }>;
  onRetry: () => void;
  onLogin: () => void;
  onRecords: () => void;
  onAccount?: () => void;
  embedded?: boolean;
}) {
  const loading = view.kind === "loading";
  const [longWait, setLongWait] = useState(false);
  useEffect(() => {
    setLongWait(false);
    if (!loading) return;
    const timer = setTimeout(() => setLongWait(true), LONG_WAIT_MS);
    return () => clearTimeout(timer);
  }, [loading]);
  const copy = view.kind === "loading" ? null : recovery[view.kind];
  const phase = view.kind === "loading" ? loadingPhaseLabel[view.phase] : "";
  const title = copy?.title ?? "습관과 기록을 불러오는 중이에요";
  const Heading = embedded ? "h2" : "h1";
  const recordsLabel = embedded ? "기록 상태 확인" : "데이터 관리";
  return (
    <section className={`starlight-loading ${embedded ? "starlight-loading-embedded" : "starlight-loading-full"}`} aria-label="별하루 기록 준비">
      <div className="starlight-loading-content">
        <StarlightMark />
        <div className="starlight-loading-message" role="status" aria-live="polite" aria-atomic="true">
          <Heading>{title}</Heading>
          {copy && <p>{copy.note}</p>}
          {loading && <p className="starlight-phase">{phase}</p>}
          {loading && longWait && <p className="starlight-loading-wait">조금 오래 걸리고 있어요. 연결을 확인하거나 데이터 관리에서 상태를 확인할 수 있어요.</p>}
        </div>
        {loading && <StarlightTrack label={phase} />}
        {copy && (
          <div className="starlight-loading-actions">
            <button type="button" className="secondary" onClick={copy.action === "retry" ? onRetry : copy.action === "login" ? onLogin : onRecords}>
              {copy.action === "retry" ? "다시 시도" : copy.action === "login" ? "로그인 확인" : recordsLabel}
            </button>
            {copy.action === "retry" && <button type="button" className="text-button" onClick={onRecords}>{recordsLabel}</button>}
          </div>
        )}
        {view.kind === "loading" && longWait && (
          <div className="starlight-loading-actions">
            {view.canRetry && <button type="button" className="secondary" onClick={onRetry}>다시 시도</button>}
            <button type="button" className="text-button" onClick={onRecords}>{recordsLabel}</button>
          </div>
        )}
        {onAccount && <button type="button" className="text-button starlight-account-link" onClick={onAccount}>계정 및 데이터 관리</button>}
      </div>
    </section>
  );
}

export function WaitingStar({ label }: { label: string }) {
  return <span className="starlight-waiting-star" role="progressbar" aria-label={label}>
    <svg viewBox="-96 -106 192 212" width="15" height="16" aria-hidden="true"><path d={STAR_OUTLINE} fill="currentColor" /></svg>
  </span>;
}

export function StarlightSyncProgress({ phase, inRecords = false }: {
  phase: SyncProgressPhase;
  inRecords?: boolean;
}) {
  const label = loadingPhaseLabel[phase];
  return (
    <section className={`starlight-sync-progress ${inRecords ? "starlight-sync-in-records" : "starlight-sync-home"}`} aria-label="동기화 진행 상태">
      <WaitingStar label={label} />
      <div role="status" aria-live="polite" aria-atomic="true">
        {inRecords ? <p>{label}</p> : (
          <>
            <strong>기록 동기화 중</strong>
            <span className="sr-only">{label}</span>
          </>
        )}
      </div>
    </section>
  );
}
