import {
  paintRecap,
  seasonFor,
  type RecapCard,
} from "@/lib/constellation/recap-card";

import { RecapZoom } from "./recap-zoom";
import { RecapSky, RecapStatus } from "./recap-sky";
import { revealDuration } from "@/lib/constellation/recap-motion";
import { useEffect, useRef, useState } from "react";
import { Download, Share2 } from "lucide-react";
import {
  downloadStarlightPng,
  STARLIGHT_PNG_WIDTH,
  STARLIGHT_PNG_HEIGHT,
  type NativeStarlightSave,
} from "@/lib/constellation/starlight-png";

export type CalendarExport = {
  nativeSave?: NativeStarlightSave;
  nativeShare?: (png: Blob, filename: string) => Promise<void>;
};
export function CalendarShare({
  data,
  nativeSave,
  nativeShare,
  children,
}: CalendarExport & { data: RecapCard; children?: React.ReactNode }) {
  const [zoom, setZoom] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [message, setMessage] = useState("");
  const [attempt, retry] = useState(0);
  const [duration, reveal] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const { period, points, total, days } = data;
  const season = seasonFor(period);
  const filename =
    "byeolharu-" + (season ? "month-" : "year-") + period + ".png";
  // Parent keys the whole export by the complete allowlisted payload.
  const initial = useRef(data);
  useEffect(() => {
    if (!canvas.current) return;
    let active = true;
    let timer: number | undefined;
    const start = performance.now();
    paintRecap(canvas.current, initial.current)
      .then((png) => {
        if (!active) return;
        const ms = revealDuration(
          performance.now() - start,
          matchMedia("(prefers-reduced-motion: reduce)").matches,
        );
        if (!ms) {
          setBlob(png);
          return;
        }
        reveal(ms);
        timer = window.setTimeout(() => setBlob(png), ms);
      })
      .catch(() => {
        if (active) setMessage("카드를 만들지 못했어요.");
      });
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [attempt]);
  const file =
    blob && typeof File === "function"
      ? new File([blob], filename, { type: "image/png" })
      : null;
  const shareable =
    nativeShare ||
    !!(
      file &&
      typeof navigator.share === "function" &&
      navigator.canShare?.({ files: [file] })
    );
  async function send(share: boolean) {
    if (!blob || busy) return;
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
      setBusy(false);
    }
  }
  return (
    <section className="cal-share">
      <div className="rec-stage" aria-busy={!blob && !message}>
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
          <RecapSky period={period} duration={duration}>
            {message || undefined}
          </RecapSky>
        )}
      </div>
      <RecapStatus>
        {blob
          ? "결산 카드가 완성됐어요"
          : message
            ? ""
            : "결산 카드를 준비하고 있어요"}
      </RecapStatus>
      {!blob && message && (
        <button
          onClick={() => {
            setMessage("");
            retry(attempt + 1);
          }}
        >
          다시 시도
        </button>
      )}

      {children}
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
      <p role="status">{message}</p>
    </section>
  );
}
