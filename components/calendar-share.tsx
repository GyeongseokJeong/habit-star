import { seasonFor, type RecapCard } from "@/lib/constellation/recap-card";

import { RecapZoom } from "./recap-zoom";
import { RecapSky, RecapStatus } from "./recap-sky";
import { useRecapCard, type RecapCache } from "./use-recap-card";
import { useRef, useState } from "react";
import { Download, Share2 } from "lucide-react";
import {
  downloadStarlightPng,
  STARLIGHT_PNG_WIDTH,
  STARLIGHT_PNG_HEIGHT,
  type NativeStarlightSave,
} from "@/lib/constellation/starlight-png";

export type CalendarExport = {
  online?: boolean;
  nativeSave?: NativeStarlightSave;
  nativeShare?: (png: Blob, filename: string) => Promise<void>;
};
export function CalendarShare({
  data,
  cache,
  online,
  nativeSave,
  nativeShare,
  children,
  previewOnly = false,
}: CalendarExport & {
  cache: RecapCache;
  data: RecapCard;
  children?: React.ReactNode;
  previewOnly?: boolean;
}) {
  const [zoom, setZoom] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { canvas, blob, phase, duration, retry, attempt } = useRecapCard(
    data,
    cache,
  );
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const retryable = phase === "error" || phase === "late";
  const [busy, setBusy] = useState(false);
  const { period, points, total, days } = data;
  const season = seasonFor(period);
  const filename =
    "byeolharu-" + (season ? "month-" : "year-") + period + ".png";
  const file =
    !previewOnly && blob && typeof File === "function"
      ? new File([blob], filename, { type: "image/png" })
      : null;
  // Reserve the disabled action while encoding, then check the actual PNG.
  const shareable =
    !previewOnly &&
    (!!nativeShare ||
      (typeof navigator !== "undefined" &&
        typeof File === "function" &&
        typeof navigator.share === "function" &&
        typeof navigator.canShare === "function" &&
        (!blob || (file && navigator.canShare({ files: [file] })))));
  async function send(share: boolean) {
    if (!blob || lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      if (share) {
        if (nativeShare) await nativeShare(blob, filename);
        else if (file) await navigator.share({ files: [file] });
      } else if (nativeSave) {
        const result = await nativeSave(blob, filename);
        if (result !== "cancelled") setMessage("이미지를 저장했어요.");
      } else downloadStarlightPng(blob, filename);
    } catch (e) {
      if (!(
        e instanceof Error &&
        (e.name === "AbortError" || /cancel/i.test(e.message))
      ))
        setMessage(
          share
            ? "공유할 수 없어요. 이미지로 저장해 주세요."
            : "저장하지 못했어요. 다시 시도해 주세요.",
        );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="cal-share">
      <div className="rec-stage" aria-busy={!blob && phase !== "error"}>
        <canvas
          aria-hidden={!blob}
          ref={canvas}
          width={STARLIGHT_PNG_WIDTH}
          height={STARLIGHT_PNG_HEIGHT}
          role="img"
          aria-label={
            period +
            " 별빛 " +
            points +
            "점, " +
            days +
            "일 " +
            total +
            "회 실천"
          }
        />
        {blob && (
          <button
            className="rec-magnify"
            ref={trigger}
            aria-label="결산 카드 확대 보기"
            aria-haspopup="dialog"
            onClick={() => setZoom(true)}
          />
        )}
        {zoom && blob && (
          <RecapZoom
            png={blob}
            label={canvas.current?.getAttribute("aria-label") ?? "결산 카드"}
            close={() => {
              setZoom(false);
              requestAnimationFrame(() => trigger.current?.focus());
            }}
          />
        )}
        {!blob && (
          <RecapSky key={attempt} period={period} duration={duration}>
            {retryable ? (
              <div className="rec-recovery">
                <strong>
                  {phase === "error"
                    ? "카드를 만들지 못했어요"
                    : "예상보다 오래 걸리고 있어요"}
                </strong>
                <small>
                  {phase === "error"
                    ? "실천 기록은 그대로 남아 있어요."
                    : "계속 기다리거나 다시 시도해 주세요."}
                </small>
                <button
                  disabled={duration !== null}
                  onClick={() => {
                    retry();
                    document
                      .getElementById("rec-back")
                      ?.focus({ preventScroll: true });
                  }}
                >
                  다시 시도
                </button>
              </div>
            ) : phase === "delay" ? (
              "카드를 완성하고 있어요"
            ) : undefined}
          </RecapSky>
        )}
      </div>
      <RecapStatus>
        {blob
          ? "결산 카드가 완성됐어요"
          : phase === "error"
            ? "카드를 만들지 못했어요. 다시 시도해 주세요."
            : phase === "late"
              ? "예상보다 오래 걸리고 있어요. 다시 시도할 수 있어요."
              : phase === "delay"
                ? "카드를 완성하고 있어요"
                : "결산 카드를 준비하고 있어요"}
      </RecapStatus>
      {previewOnly ? (
        <p>예시 카드예요. 실제 기록에는 영향을 주지 않아요.</p>
      ) : (
        <>
          {children && <div inert={busy}>{children}</div>}
          <p>습관 이름과 메모는 카드에 담기지 않아요.</p>
          <div className="rec-actions">
            <button disabled={busy || !blob} onClick={() => send(false)}>
              <Download size={16} />
              이미지 저장
            </button>
            {shareable && (
              <button disabled={busy || !blob} onClick={() => send(true)}>
                <Share2 size={16} />
                공유
              </button>
            )}
          </div>
          <p role="status">
            {message ||
              (online === false && blob
                ? "오프라인에서도 이미지를 저장할 수 있어요."
                : "")}
          </p>
        </>
      )}
    </section>
  );
}
