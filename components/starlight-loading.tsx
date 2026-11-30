"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { loadingPhaseLabel, type StartupLoadingView, type SyncProgressPhase } from "@/lib/habits/starlight-loading";

const LONG_WAIT_MS = 8000;
const recovery = {
  offline: { title: "인터넷 연결을 기다리고 있어요", note: "처음 가져오는 회원 기록은 인터넷 연결이 필요해요. 연결되면 다시 시도해 주세요.", action: "records" },
  retry: { title: "기록을 불러오지 못했어요", note: "연결 상태를 확인하고 다시 시도해 주세요. 이미 이 기기에 저장된 기록은 유지돼요.", action: "retry" },
  auth: { title: "로그인 확인이 필요해요", note: "기존 기록에 접근하려면 인터넷에 연결한 뒤 계정을 다시 확인해 주세요.", action: "login" },
  storage: { title: "기기 기록을 확인해 주세요", note: "데이터 관리에서 저장 상태를 확인할 수 있어요.", action: "records" },
} as const;

function StarlightTrack({ label }: { label: string }) {
  return (
    <div className="starlight-track" role="progressbar" aria-label={label}>
      <span className="starlight-track-comet" aria-hidden="true"><Sparkles size={18} strokeWidth={1.8} /></span>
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
        <div className="starlight-loading-brand" aria-hidden="true">
          <span className="starlight-loading-star"><Sparkles size={44} strokeWidth={1.55} /></span>
          <strong>별하루</strong><small>BYEOLHARU</small>
        </div>
        <div role="status" aria-live="polite" aria-atomic="true">
          <Heading>{title}</Heading>
          <p>{copy?.note ?? "나의 소중한 기록을 이 기기에 준비하고 있어요."}</p>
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

export function StarlightSyncProgress({ phase, localReady = true, inRecords = false }: {
  phase: SyncProgressPhase;
  localReady?: boolean;
  inRecords?: boolean;
}) {
  const label = loadingPhaseLabel[phase];
  return (
    <section className={`starlight-sync-progress${inRecords ? " starlight-sync-in-records" : ""}`} aria-label="동기화 진행 상태">
      <div role="status" aria-live="polite" aria-atomic="true">
        {!inRecords && <strong><Sparkles size={17} aria-hidden="true" /> 클라우드 기록 동기화 중</strong>}
        <p>{label}</p>
        {!inRecords && localReady && <small>동기화하는 동안에도 습관을 기록할 수 있어요.</small>}
      </div>
      <StarlightTrack label={label} />
    </section>
  );
}
