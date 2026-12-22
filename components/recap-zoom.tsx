import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Minus, Plus, X } from "lucide-react";

type XY = { x: number; y: number };
function gesture(points: Map<number, XY>) {
  const [a, b = a] = points.values();
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    span: Math.hypot(a.x - b.x, a.y - b.y),
  };
}
export function RecapZoom({
  png,
  label,
  close,
}: {
  png: Blob;
  label: string;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    img = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, XY>());
  const [view, change] = useState({ x: 0, y: 0, scale: 1 });
  useEffect(() => {
    const d = ref.current!,
      picture = img.current!;
    const url = URL.createObjectURL(png);
    picture.src = url;
    d.showModal();
    return () => {
      d.close();
      URL.revokeObjectURL(url);
    };
  }, [png]);
  function move(
    factor: number,
    delta = { x: 0, y: 0 },
    origin = { x: 0, y: 0 },
  ) {
    const node = img.current!;
    const w = node.clientWidth,
      h = node.clientHeight;
    change((prev) => {
      const scale = Math.max(1, Math.min(4, prev.scale * factor));
      const axis = (v: number, o: number, shift: number, size: number) => {
        const limit = (size * (scale - 1)) / 2;
        return Math.max(
          -limit,
          Math.min(limit, ((v - o) * scale) / prev.scale + o + shift),
        );
      };
      return {
        scale,
        x: axis(prev.x, origin.x, delta.x, w),
        y: axis(prev.y, origin.y, delta.y, h),
      };
    });
  }
  function point(e: PointerEvent) {
    return { x: e.clientX, y: e.clientY };
  }
  return (
    <dialog
      ref={ref}
      className="rec-zoom"
      aria-label="결산 카드 확대"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
    >
      <div className="rec-zoom-tools">
        <button
          aria-label="축소"
          disabled={view.scale <= 1}
          onClick={() => move(1 / 1.5)}
        >
          <Minus />
        </button>
        <button aria-label="원래 크기" onClick={() => move(0)}>
          {Math.round(view.scale * 100)}%
        </button>
        <button
          aria-label="확대"
          disabled={view.scale >= 4}
          onClick={() => move(1.5)}
        >
          <Plus />
        </button>
        <button className="modal-back" aria-label="확대 보기 닫기" onClick={close}>
          <X />
        </button>
      </div>
      <div
        className="rec-gesture"
        tabIndex={0}
        role="group"
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown Home"
        aria-label="확대된 카드 이동, 방향키로 이동하고 Home 키로 원래 크기로 돌아갑니다"
        onKeyDown={(event) => {
          if (event.altKey || event.metaKey || event.ctrlKey) return;
          const { key } = event;
          if (key === "Home") move(0);
          else if (key === "ArrowLeft") move(1, { x: 48, y: 0 });
          else if (key === "ArrowRight") move(1, { x: -48, y: 0 });
          else if (key === "ArrowUp") move(1, { x: 0, y: 48 });
          else if (key === "ArrowDown") move(1, { x: 0, y: -48 });
          else return;
          event.preventDefault();
        }}
        onPointerDown={(e) => {
          if (pointers.current.size >= 2) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          pointers.current.set(e.pointerId, point(e));
        }}
        onLostPointerCapture={(e) => pointers.current.delete(e.pointerId)}
        onPointerMove={(e) => {
          const active = pointers.current;
          if (!active.has(e.pointerId)) return;
          const prev = gesture(active);
          active.set(e.pointerId, point(e));
          const now = gesture(active);
          const box = e.currentTarget.getBoundingClientRect();
          move(
            prev.span ? now.span / prev.span : 1,
            { x: now.x - prev.x, y: now.y - prev.y },
            {
              x: prev.x - box.left - box.width / 2,
              y: prev.y - box.top - box.height / 2,
            },
          );
        }}
      >
        <img
          ref={img}
          draggable={false}
          alt={label}
          style={{
            transform: `translate(${view.x}px,${view.y}px) scale(${view.scale})`,
          }}
        />
      </div>
    </dialog>
  );
}
