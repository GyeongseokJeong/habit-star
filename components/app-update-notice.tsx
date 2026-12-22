"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ArrowDownToLine, CalendarCheck, ChartNoAxesCombined, ChevronRight, Sparkles, X } from "lucide-react";
import { updateActionLabel, updateStatusLabel, type NativeUpdateControls } from "@/lib/habits/native-app-update";
import { FeatureTour } from "./feature-tour";

const icons = [CalendarCheck, ChartNoAxesCombined, Sparkles];

function UpdateSheet({ update }: { update: NativeUpdateControls }) {
  const ref = useRef<HTMLDialogElement>(null);
  const startY = useRef<number | null>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    dialog.querySelector("h2")?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      document.body.style.overflow = previous;
    };
  }, []);
  const later = () => {
    if (!update.busy) update.dismiss();
  };
  return (
    <dialog
      ref={ref}
      className="up-sheet"
      aria-labelledby="up-offer"
      onCancel={(e) => {
        e.preventDefault();
        later();
      }}
      onClick={(e) => {
        if (e.target === ref.current && e.clientY < e.currentTarget.getBoundingClientRect().top) later();
      }}
    >
      <header
        onTouchStart={(e) => {
          startY.current = e.touches[0].clientY;
        }}
        onTouchEnd={(e) => {
          if (startY.current !== null && e.changedTouches[0].clientY - startY.current > 60) later();
          startY.current = null;
        }}
      >
        <Sparkles aria-hidden size={21} />
        <h2 id="up-offer" tabIndex={-1}>
          별하루가 새로워졌어요
        </h2>
        <button
          type="button"
          className="icon-button"
          data-update-back
          aria-label="닫기"
          disabled={update.busy}
          onClick={later}
        >
          <X size={20} />
        </button>
      </header>
      <ul>
        {update.features?.map(({ title, description }, i) => {
          const Icon = icons[i];
          return (
            <li key={i}>
              <span className="up-symbol">
                <Icon aria-hidden size={21} />
              </span>
              <div>
                <strong>{title}</strong>
                <p>{description}</p>
              </div>
            </li>
          );
        })}
      </ul>
      <footer>
        <button type="button" className="secondary" disabled={update.busy} onClick={later}>
          나중에
        </button>
        <button type="button" className="primary" disabled={update.busy} onClick={update.act}>
          업데이트하기
        </button>
      </footer>
    </dialog>
  );
}

export function AppUpdateNotice({ update }: { update: NativeUpdateControls }) {
  useLayoutEffect(() => {
    if (update.welcome) update.markWelcomeShown();
  }, [update.welcome, update.markWelcomeShown]);
  if (update.welcome) return <FeatureTour onClose={update.finishWelcome} />;
  if (update.features) return <UpdateSheet update={update} />;
  const { status, percent } = update.info;
  const loading = status === "downloading";
  return (
    <section className="app-update-notice" aria-label="앱 업데이트 안내">
      <div className="app-update-message">
        <ArrowDownToLine size={19} aria-hidden="true" />
        <span role="status">
          {loading ? "업데이트 다운로드 중" : updateStatusLabel(update.info, update.error)}
        </span>
        {loading && percent !== undefined && <span>{percent}%</span>}
      </div>
      {loading ? (
        <progress aria-label="업데이트 다운로드" max={100} value={percent} />
      ) : (
        <div className="app-update-actions">
          <button type="button" className="primary" disabled={update.busy} onClick={update.act}>
            {updateActionLabel(status)}
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={status === "downloaded" ? "재시작 미루기" : "업데이트 안내 닫기"}
            disabled={update.busy}
            onClick={update.dismiss}
          >
            <X size={18} />
          </button>
        </div>
      )}
    </section>
  );
}

export function AppUpdateSettings({ update, blocked }: { update: NativeUpdateControls; blocked: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <>
      {update.info.status !== "unavailable" && (
        <div className="app-update-settings">
          <div>
            <strong>앱 업데이트</strong>
            <small role="status">{updateStatusLabel(update.info, update.error)}</small>
          </div>
          <button
            type="button"
            className="secondary"
            disabled={
              blocked || update.busy || update.info.status === "downloading" || update.info.status === "checking"
            }
            aria-busy={update.busy}
            onClick={update.act}
          >
            {updateActionLabel(update.info.status)}
          </button>
        </div>
      )}
      {update.replayUntil > Date.now() && (
        <button
          type="button"
          className="account-action-row"
          disabled={blocked}
          onClick={() => {
            if (Date.now() < update.replayUntil) setShow(true);
          }}
        >
          <Sparkles size={18} />
          <span>새로운 기능 다시 보기</span>
          <ChevronRight size={17} />
        </button>
      )}
      {show && <FeatureTour replay onClose={() => setShow(false)} />}
    </>
  );
}
