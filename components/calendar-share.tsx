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
// Explicit allowlist. Do not capture the document, habit titles, memos or account.
type Card = {
  month: string;
  days: number;
  total: number;
  points: number;
  art: string;
};
async function paint(canvas: HTMLCanvasElement, data: Card) {
  const image = new Image();
  image.src = data.art;
  await Promise.all([image.decode(), document.fonts.ready]);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error();
  const w = canvas.width,
    h = canvas.height;
  ctx.fillStyle = "#101321";
  ctx.fillRect(0, 0, w, h);
  const height = (w * image.naturalHeight) / image.naturalWidth;
  ctx.drawImage(image, 0, 250, w, height);
  const shade = ctx.createLinearGradient(0, 250, 0, 250 + height);
  shade.addColorStop(0, "#101321");
  shade.addColorStop(0.28, "#10132100");
  shade.addColorStop(0.68, "#10132100");
  shade.addColorStop(1, "#101321");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 248, w, height + 4);
  ctx.textAlign = "center";
  const label = (value: string, y: number, size: number, color: string) => {
    ctx.fillStyle = color;
    ctx.font = "600 " + size + "px " + getComputedStyle(canvas).fontFamily;
    ctx.fillText(value, w / 2, y, w - 90);
  };
  label(
    data.month.slice(0, 4) + "년 " + Number(data.month.slice(-2)) + "월의 별빛",
    186,
    62,
    "#f4f3ff",
  );
  label("+" + data.points + "점", 873, 110, "#ffd687");
  label(
    "실천한 날 " + data.days + "일   ·   총 실천 " + data.total + "회",
    1010,
    50,
    "#f4f3ff",
  );
  label("✦  별하루", 1230, 43, "#e4d5ff");
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error())), "image/png"),
  );
}

export function CalendarShare({
  data,
  nativeSave,
  nativeShare,
}: CalendarExport & { data: Card }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const { month, points, total, days, art } = data;
  const filename = "byeolharu-month-" + month + ".png";
  useEffect(() => {
    if (!preview || !canvas.current) return;
    let active = true;
    setMessage("");
    setBlob(null);
    paint(canvas.current, { month, days, total, points, art })
      .then((png) => {
        if (active) setBlob(png);
      })
      .catch(() => {
        if (active)
          setMessage("카드를 만들지 못했어요. 닫고 다시 시도해 주세요.");
      });
    return () => {
      active = false;
    };
  }, [preview, month, points, days, total, art]);
  const file =
    blob && typeof File === "function"
      ? new File([blob], filename, { type: "image/png" })
      : null;
  const shareable =
    nativeShare ||
    !!(file && typeof navigator.share === "function" && navigator.canShare?.({ files: [file] }));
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
      <button
        aria-expanded={preview}
        disabled={busy}
        onClick={() => {
          setBlob(null);
          setPreview(!preview);
        }}
      >
        <Share2 size={16} />
        {preview ? "미리보기 닫기" : "월 결산 카드 만들기"}
      </button>
      {preview && (
        <>
          <canvas
            ref={canvas}
            width={STARLIGHT_PNG_WIDTH}
            height={STARLIGHT_PNG_HEIGHT}
            role="img"
            aria-label={
              month +
              " 별빛 " +
              points +
              "점, " +
              days +
              "일 " +
              total +
              "회 실천"
            }
          />
          <p>습관 이름과 메모는 담지 않아요.</p>
          <div>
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
        </>
      )}
    </section>
  );
}
