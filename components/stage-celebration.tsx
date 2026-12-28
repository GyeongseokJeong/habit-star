"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, Sparkles, X } from "lucide-react";
import type { ConstellationStageNumber } from "@/lib/constellation/art";
import {
  collectionArt,
  type ConstellationCollection,
} from "@/lib/constellation/collections";
import {
  stageDuration,
  stagePainter,
} from "@/lib/constellation/stage-animation";

const captions = [
  "",
  "",
  "작은 실천들이 별빛으로 모였어요.",
  "하루하루의 별빛이 이어지고 있어요.",
  "나만의 별자리가 모습을 드러냈어요.",
  "꾸준한 하루가 찬란하게 빛나요.",
  "매일의 작은 실천이 은하가 되었어요.",
];
const stories: Record<string, string> = {
  worldtree: "뿌리에서 올라온 빛이\n가지마다 피어나요.",
  deer: "두 뿔에 모인 별빛이\n밤하늘로 퍼져요.",
  whale: "고래가 품은 별빛이\n은하를 그려요.",
};

function Laurel() {
  return (
    <svg aria-hidden="true" viewBox="0 0 42 22" fill="currentColor">
      <path d="M41 19Q21 20 2 5Q20 23 41 20z" />
      <path d="M13 12Q4 10 1 2Q10 4 13 12M20 15Q12 11 12 4Q18 6 20 15M29 18Q22 15 21 8Q28 11 29 18M16 16Q8 11 3 14Q9 19 16 16M26 19Q18 16 12 20Q21 22 26 19M37 19Q32 18 30 12Q37 14 37 19" />
    </svg>
  );
}

type Props = {
  collection: ConstellationCollection;
  stage: ConstellationStageNumber;
  onClose: () => void;
  preview?: boolean;
};

export function StageCelebration({
  collection,
  stage,
  onClose,
  preview,
}: Props) {
  const art = collectionArt(collection, stage);
  const final = stage === 6;
  const [reveal, setReveal] = useState(final);
  const [viewing, setViewing] = useState(false);
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const layer = useRef<HTMLCanvasElement>(null);
  const sparks = useRef<HTMLCanvasElement>(null);
  const skip = useRef<HTMLButtonElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const title = useId();
  const closeLabel = preview ? "체험으로 돌아가기" : "홈으로 돌아가기";
  const back = () => (viewing ? setViewing(false) : onClose());

  useLayoutEffect(() => {
    const el = dialog.current!;
    const origin = document.activeElement;
    const overflow = document.body.style.overflow;
    el.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      el.close();
      document.body.style.overflow = overflow;
      const target =
        origin instanceof HTMLElement &&
        origin.isConnected &&
        origin !== document.body
          ? origin
          : document.querySelector<HTMLElement>(
              ".home-undo button, .normal-done-toggle, .starlit-card",
            );
      target?.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    (reveal ? skip : action).current?.focus({ preventScroll: true });
  }, [reveal, viewing]);

  useLayoutEffect(() => {
    if (failed) {
      setReveal(false);
      return;
    }
    const canvas = layer.current!;
    const img = image.current!;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const paint = stagePainter(
      img,
      canvas,
      sparks.current,
      stage,
      collection.id,
    );
    let frame = 0;
    let disposed = false;
    let start = 0;
    const duration = stageDuration[stage];
    const finish = () => {
      cancelAnimationFrame(frame);
      if (final) setReveal(false);
      else paint(duration);
    };
    const step = (time: number) => {
      if (disposed) return;
      if (!start) start = time;
      const elapsed = time - start;
      if (elapsed >= duration || document.hidden || media.matches)
        return finish();
      paint(elapsed);
      frame = requestAnimationFrame(step);
    };
    // Image decoding must never gate a close, a skip, or a saved record.
    const play = () => {
      if (disposed) return;
      if (final && !reveal) paint(duration);
      else if (media.matches) finish();
      else frame = requestAnimationFrame(step);
    };
    if (img.complete) play();
    else img.addEventListener("load", play, { once: true });
    const deadline =
      final && reveal ? window.setTimeout(finish, duration + 800) : undefined;
    media.addEventListener("change", finish);
    return () => {
      disposed = true;
      clearTimeout(deadline);
      cancelAnimationFrame(frame);
      img.removeEventListener("load", play);
      media.removeEventListener("change", finish);
    };
  }, [stage, collection.id, failed, reveal, final]);

  const heading = final ? "최종 단계 달성!" : "한 단계 올랐어요!";
  return (
    <dialog
      ref={dialog}
      className="stage-rise"
      data-stage={stage}
      data-collection={collection.id}
      data-viewing={viewing || undefined}
      data-revealing={reveal || undefined}
      aria-labelledby={title}
      onCancel={(e) => {
        e.preventDefault();
        back();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) back();
      }}
    >
      {final && (
        <canvas
          ref={sparks}
          className="rise-sparks"
          width="660"
          height="1020"
          aria-hidden="true"
        />
      )}
      <div className="rise-card">
        <div className="rise-art">
          {failed ? (
            <p>원화를 불러오지 못했어요.</p>
          ) : (
            <img
              ref={image}
              src={art.src}
              width={art.width}
              height={art.height}
              alt={collection.label + " " + stage + "단계 원화"}
              onError={() => setFailed(true)}
            />
          )}
          <canvas ref={layer} width="630" height="945" aria-hidden="true" />
        </div>
        {!viewing && (
          <header id={title}>
            <h2>
              {!final && <Sparkles aria-hidden="true" />}
              {heading}
              {!final && <Sparkles aria-hidden="true" />}
            </h2>
            <div>
              <strong>{collection.label}</strong> · {stage - 1}단계{" "}
              <ArrowRight aria-hidden="true" />
              <b>{stage}단계</b>
            </div>
          </header>
        )}
        {reveal ? (
          <button
            ref={skip}
            type="button"
            className="rise-skip"
            onClick={() => setReveal(false)}
          >
            <span>
              {stories[collection.id] ??
                "차곡차곡 모인 별빛이\n은하가 되었어요."}
            </span>
            <small>눌러서 건너뛰기</small>
          </button>
        ) : viewing ? (
          <div className="rise-gallery">
            <div id={title}>
              <small>
                STAGE {stage} · {art.min}점 달성
              </small>
              <strong>
                {collection.label} · {art.title}
              </strong>
            </div>
            <button type="button" ref={action} onClick={onClose}>
              {preview ? "체험으로" : "홈으로"}
            </button>
          </div>
        ) : (
          <div className="rise-copy">
            <div className="rise-result">
              <h3>
                {final && <Laurel />}
                {art.title}
                {final && <Laurel />}
              </h3>
              <span>
                <Sparkles aria-hidden="true" />
                {art.min}점 달성
              </span>
            </div>
            <p>{captions[stage]}</p>
            <button
              className={final ? "rise-next" : "rise-next modal-back"}
              type="button"
              ref={action}
              onClick={() => (final && !failed ? setViewing(true) : onClose())}
            >
              {final && !failed ? "내 별자리 감상하기" : "계속하기"}
            </button>
          </div>
        )}
        {final && (
          <button
            type="button"
            className="rise-close modal-back"
            aria-label={viewing ? "원화 닫기" : closeLabel}
            onClick={back}
          >
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>
    </dialog>
  );
}
