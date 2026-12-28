import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRightLeft,
  ChartNoAxesColumn,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  History,
  Infinity as Unlimited,
  Link2,
  Sparkles,
  X,
} from "lucide-react";
import {
  collectionArt,
  DEFAULT_COLLECTION,
} from "@/lib/constellation/collections";
import { StoreEffects } from "./store-effects";
import type { EffectTrial } from "./practice-effect";
import type { Plus } from "@/lib/insights/plus";
import {
  purchaseLabel,
  type Shortcut,
  type storeContent,
} from "@/lib/insights/store";

const icons = {
  limit: Unlimited,
  week: Sparkles,
  single: ChartNoAxesColumn,
  link: Link2,
  pair: ArrowRightLeft,
};
const art = collectionArt(DEFAULT_COLLECTION, 4).homeSrc;

type StoreProps = {
  plus: Plus;
  content: ReturnType<typeof storeContent>;
  back: () => void;
  visit: (id: Shortcut) => void;
  retry?: () => void;
  homeArt?: import("@/lib/constellation/collections").CollectionArtwork;
  showEffects?: boolean;
  onEffects?: (open: boolean) => void;
  preview?: {
    effects?: EffectTrial;
    controls: React.ReactNode;
    checkout: React.ReactNode;
    sample?: unknown;
  };
};

function Checkout({
  plus,
  preview,
  guide,
  open,
}: Pick<StoreProps, "plus" | "preview"> & {
  guide?: boolean;
  open: () => void;
}) {
  const enabled =
    plus.canBuy && !!plus.price?.trim() && !plus.busy && !plus.checking;
  return (
    <>
      {!guide && (
        <p>
          {preview && plus.price ? plus.price + " · " : ""}1회 결제 · 자동 갱신
          없음
        </p>
      )}
      {preview ? (
        preview.checkout
      ) : (
        <button
          type="button"
          className="store-buy"
          disabled={!enabled}
          onClick={plus.buy}
        >
          {purchaseLabel(plus)}
        </button>
      )}
      <div className="store-actions">
        {!guide && (
          <button type="button" onClick={open}>
            구매 안내
          </button>
        )}
        {plus.restore && (
          <button
            type="button"
            disabled={
              plus.busy || plus.checking || plus.playState === "disabled"
            }
            onClick={plus.restore}
          >
            구매 복원
          </button>
        )}
      </div>
      {!plus.busy && plus.notice && plus.playState !== "disabled" && (
        <p role="status">{plus.notice}</p>
      )}
    </>
  );
}

function PurchaseInfo({
  plus,
  preview,
  close,
}: Pick<StoreProps, "plus" | "preview"> & { close: () => void }) {
  const sheet = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = sheet.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={sheet}
      className="store-sheet"
      aria-labelledby="purchase-title"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
    >
      <header>
        <h2 id="purchase-title">{plus.paid ? "구매 정보" : "구매 안내"}</h2>
        <button
          type="button"
          className="modal-back"
          aria-label="닫기"
          onClick={close}
        >
          <X />
        </button>
      </header>
      <div className="in-between">
        <h3>별하루 플러스</h3>
        <strong>
          {plus.paid
            ? "이용 중"
            : (plus.canBuy || preview) && !plus.busy
              ? plus.price
              : ""}
        </strong>
      </div>
      <p>1회 결제 · 자동 갱신 없음</p>
      <h3>이용 시작</h3>
      <p>
        {plus.paid
          ? "습관을 무제한 등록할 수 있어요."
          : plus.limited
            ? "구매 즉시 습관을 무제한 등록할 수 있어요."
            : plus.legacy
              ? "습관 무제한 등록은 계속 무료예요."
              : "현재 습관 수에는 제한이 없어요."}
        <br />
        맞춤 분석은 기록이 충분할 때만 표시돼요.
      </p>
      <h3>분석 기간</h3>
      <p>
        기본 분석 기간은 지난 12주예요. 요일 지정 습관이 있으면 습관별 분석과
        연관성은 최대 24주까지 볼 수 있어요.
      </p>
      {preview ? (
        <p>테스트 전용으로 실제 결제는 진행되지 않아요.</p>
      ) : (
        <p>
          구매한 Google Play 계정으로 복원할 수 있어요. 같은 기기에서 별하루
          계정을 바꿔도 이용할 수 있어요.
        </p>
      )}
      {!plus.paid ? (
        <Checkout plus={plus} preview={preview} guide open={close} />
      ) : (
        plus.playState === "unavailable" && <p role="status">{plus.notice}</p>
      )}
    </dialog>
  );
}

export function PlusStore({
  plus,
  content,
  back,
  visit,
  retry,
  preview,
  homeArt,
  showEffects = false,
  onEffects,
}: StoreProps) {
  const [info, show] = useState(false);
  const open = () => show(true);
  const close = () => show(false);
  const first = useRef<HTMLButtonElement>(null);
  const switchTab = (effects: boolean) => {
    onEffects?.(effects);
    first.current?.closest("dialog")?.scrollTo(0, 0);
  };
  const initiallyPaid = useRef(plus.paid);
  useEffect(() => {
    if (plus.paid !== initiallyPaid.current) {
      initiallyPaid.current = plus.paid;
      show(false);
      first.current?.focus();
    }
  }, [plus.paid]);

  return (
    <div className="in-root store-root">
      <header className="in-top">
        <button
          ref={first}
          className="modal-back"
          type="button"
          aria-label="뒤로 가기"
          onClick={back}
        >
          <ChevronLeft />
        </button>
        <h1>별빛 스토어</h1>
        <button
          type="button"
          aria-label={showEffects ? "내 효과 보기" : plus.paid ? "구매 정보 열기" : "구매 안내 열기"}
          onClick={open}
        >
          <History size={21} />
        </button>
      </header>
      <div className="store-tabs" role="group" aria-label="스토어 메뉴">
        <button type="button" aria-pressed={showEffects} onClick={() => switchTab(true)}>효과</button>
        {["컬렉션", "테마"].map((t) => (
          <button
            type="button"
            key={t}
            disabled
            aria-label={t + " 준비 중"}
            title="준비 중"
          >
            {t}
          </button>
        ))}
        <button type="button" aria-pressed={!showEffects} onClick={() => switchTab(false)}>플러스</button>
      </div>
      {showEffects ? (
        <StoreEffects homeArt={homeArt} trial={preview?.effects} inventory={info} closeInventory={close} />
      ) : (
        <PlusContent plus={plus} content={content} visit={visit} retry={retry} preview={preview} info={info} open={open} close={close} />
      )}
    </div>
  );
}

function PlusContent({ plus, content, visit, retry, preview, info, open, close }: Omit<StoreProps, "back"> & {
  info: boolean;
  open: () => void;
  close: () => void;
}) {
  return (
    <>
      {preview && (
        <details>
          <summary>
            테스트 설정{preview.sample ? " · 읽기 전용 예시" : " · 내 기록"}
          </summary>
          {preview.controls}
        </details>
      )}
      <section
        className="store-banner"
        style={{
          backgroundImage:
            'linear-gradient(90deg,#1a1e32 33%,#1a1e32ad 67%,#15162e30),url("' +
            art +
            '")',
        }}
      >
        <h2>별하루 플러스</h2>
        <p role="status">
          {plus.paid && <CircleCheck size={16} aria-hidden />}
          {content.caption}
        </p>
      </section>
      {retry && (
        <button type="button" onClick={retry}>
          분석 다시 시도
        </button>
      )}
      <ul
        className="store-features"
        aria-label={plus.paid ? "바로가기" : "주요 기능"}
      >
        {content.features.map(({ id, title, detail, badge }) => {
          const Icon = icons[id];
          const body = (
            <>
              <Icon aria-hidden size={23} />
              <span>
                <strong>
                  {title}
                  {badge && <small>{badge}</small>}
                </strong>
                <span>{detail}</span>
              </span>
            </>
          );
          return (
            <li key={id}>
              {plus.paid && id !== "limit" ? (
                <button type="button" onClick={() => visit(id)}>
                  {body}
                  <ChevronRight aria-hidden size={17} />
                </button>
              ) : (
                <div>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      {!plus.paid && !plus.limited && (
        <p className="store-policy">
          {plus.legacy
            ? "습관 무제한 등록은 계속 무료예요"
            : plus.checking
              ? "이용 상태를 확인하고 있어요"
              : "현재 습관 수에는 제한이 없어요"}
        </p>
      )}
      <footer className="store-footer">
        {plus.paid ? (
          <button type="button" onClick={open}>
            구매 정보 <ChevronRight size={16} aria-hidden />
          </button>
        ) : (
          <Checkout plus={plus} preview={preview} open={open} />
        )}
      </footer>
      {info && <PurchaseInfo plus={plus} preview={preview} close={close} />}
    </>
  );
}
