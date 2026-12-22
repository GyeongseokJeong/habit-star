import { useLayoutEffect, useRef } from "react";
import { Sparkles, X } from "lucide-react";
import type { Report } from "@/lib/habits/sealed-recap";

export function RecapSheet({
  report,
  trigger,
  close,
}: {
  report: Report;
  trigger: HTMLButtonElement;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const annual = !!report.months;
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => {
      el.close();
      if (trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [trigger]);

  return (
    <dialog
      ref={dialog}
      className="rec-sheet"
      aria-labelledby="rec-sheet-title"
      aria-describedby="rec-sheet-help"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="rec-sheet-panel">
        <div
          className="rec-grip"
          aria-hidden="true"
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            drag.current = { x: e.clientX, y: e.clientY };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
          onPointerUp={(e) => {
            const start = drag.current;
            if (!start || !e.isPrimary) return;
            drag.current = null;
            if (
              e.clientY - start.y >
              Math.max(42, Math.abs(e.clientX - start.x))
            )
              close();
          }}
        />
        {/* Android Back targets the last button in .modal-top. */}
        <div className="modal-top">
          <Sparkles size={18} aria-hidden="true" />
          <h2 id="rec-sheet-title">{annual ? "연간" : "월간"} 결산 안내</h2>
          <button type="button" aria-label="닫기" onClick={close}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="rec-help" id="rec-sheet-help">
          <p>
            {report.baseline
              ? "처음 보관한 기록을 기준으로 만든 결산이에요."
              : annual
                ? "매년 1월 2일 오전 5시에 지난해 결산이 완성돼요."
                : "매월 2일 오전 5시에 지난달 결산이 완성돼요."}
          </p>
          <p>이후 변경된 기록은 달력에서 확인할 수 있어요.</p>
        </div>
      </div>
    </dialog>
  );
}
