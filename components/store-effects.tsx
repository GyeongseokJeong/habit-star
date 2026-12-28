import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, Droplets, House, Sparkles, X } from "lucide-react";
import { CheckSparkles, playCheckSparkles, stopCheck } from "./check-sparkles";
import {
  basicEffect,
  EffectIcon,
  EffectLayer,
  effects,
  PracticeEffect,
  useReducedMotion,
  type EffectChoice,
  type EffectId,
  type EffectStore,
} from "./practice-effect";

import { collectionArt, DEFAULT_COLLECTION, type CollectionArtwork } from "@/lib/constellation/collections";
import { EffectHomeTrial } from "./effect-home-trial";

const ids = Object.keys(effects) as EffectId[];
const freeEffects: readonly EffectId[] = ["basic"];

function ExampleCheck({ choice, still, paused = false }: { choice: EffectChoice; still: boolean; paused?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [repeat, replay] = useState(0);
  const label = effects[choice.id].name;
  useEffect(() => {
    if (paused || still) return;
    const button = ref.current!;
    const play = () => playCheckSparkles(button);
    const frame = requestAnimationFrame(play);
    const timer = !repeat ? window.setTimeout(play, 1740) : undefined;
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      stopCheck(button);
    };
  }, [choice, repeat, paused, still]);
  return (
    <button
      type="button"
      className="fx-check"
      ref={ref}
      disabled={still}
      aria-label={label + (still ? " · 동작 줄이기 사용 중" : " 체크 효과 다시 보기")}
      onClick={() => replay((n) => n + 1)}
    >
      <i aria-hidden="true">
        <Droplets size={21} />
      </i>
      <div className="fx-label">
        <b>물 한 잔 마시기</b>
        <small>{still ? "동작 줄이기 사용 중" : "체크 효과 다시 보기"}</small>
      </div>
      <span aria-hidden="true">
        <Check size={15} />
      </span>
      <CheckSparkles />
    </button>
  );
}

function EffectSheet({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="store-sheet fx-sheet"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        close();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button type="button" className="modal-back" aria-label="닫기" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}

// Keep the selected row in view after a purchase moves it to another group,
// or when a longer checkout message changes the available height.
function useEffectList(choice: EffectChoice, owned: readonly EffectId[], covered: boolean) {
  const list = useRef<HTMLDivElement>(null);
  // Play can return a fresh array without a change in ownership.
  const ownership = owned.join(",");
  useLayoutEffect(() => {
    const box = list.current;
    if (!box || covered) return;
    const selected = box.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!selected) return;
    const reveal = () => {
      const bounds = box.getBoundingClientRect();
      const row = selected.getBoundingClientRect();
      const groupTop = selected.closest("section")?.getBoundingClientRect().top ?? row.top;
      const top = row.bottom - groupTop <= bounds.height ? groupTop : row.top;
      if (top < bounds.top) {
        box.scrollTop -= Math.ceil(bounds.top - top);
      } else if (row.bottom > bounds.bottom) {
        box.scrollTop += Math.ceil(row.bottom - bounds.bottom) + 4;
      }
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(box);
    return () => observer.disconnect();
  }, [choice, ownership, covered]);
  return list;
}

export function StoreEffects({
  store,
  homeArt,
  inventory,
  closeInventory,
}: {
  store?: EffectStore;
  homeArt?: CollectionArtwork;
  inventory: boolean;
  closeInventory: () => void;
}) {
  const play = store?.play;
  const active = store?.active ?? basicEffect;
  const owned = store?.owned ?? freeEffects;
  const available = ids.filter((id) => !owned.includes(id));
  const [choice, select] = useState<EffectChoice>(() => (active.id === "basic" ? { id: "rain" } : active));
  const [preview, show] = useState(false);

  const [notice, announce] = useState("");
  const still = useReducedMotion();
  const { id } = choice;
  const name = effects[id].name;
  const current = id === active.id;
  const art = homeArt ?? collectionArt(DEFAULT_COLLECTION, 4);
  const list = useEffectList(choice, owned, inventory || preview);
  const selectItem = (key: EffectId) => {
    select({ id: key });
    announce("");
    if (inventory) closeInventory();
  };
  function group(title: string, items: readonly EffectId[]) {
    if (!items.length) return null;
    return (
      <section className="fx-list" aria-label={title}>
        <h3>
          {title} <span>{items.length}</span>
        </h3>
        {items.map((key) => (
          <button type="button" key={key} className="fx-row" aria-pressed={key === id} onClick={() => selectItem(key)}>
            <EffectIcon id={key} />
            <b>{effects[key].name}</b>
            <strong data-current={key === active.id}>
              {key === active.id ? (
                <>
                  <Check size={14} />
                  사용 중
                </>
              ) : key === "basic" ? (
                "기본 제공"
              ) : owned.includes(key) ? (
                "보유 중"
              ) : (
                (play?.label(key) ?? "900원")
              )}
            </strong>
          </button>
        ))}
      </section>
    );
  }
  const action = (
    <footer className="fx-footer">
      {current ? (
        <strong>
          <Check size={17} />
          {name} 사용 중
        </strong>
      ) : (
        store?.action(
          choice,
          () => {
            show(false);
            announce(name + " 효과를 홈에 적용했어요.");
          },
          () => announce("내 효과에 담았어요. 홈에 적용해 보세요."),
        )
      )}
      <p role="status" id="effect-action-help">
        {still && (
          <b>
            동작 줄이기 사용 중 · 애니메이션이 꺼져 있어요
            <br />
          </b>
        )}
        {play
          ? play.help(id)
          : store
            ? notice ||
              (owned.includes(id) ? "홈 카드와 습관 체크에 적용돼요" : "홈 배경과 습관 체크에 적용 · 실제 결제 없음")
            : "미리보기만 가능해요 · 판매 준비 중"}
      </p>
    </footer>
  );
  return (
    <PracticeEffect.Provider value={choice}>
      <div className="fx-preview" role="group" aria-label={name + " 미리보기"}>
        <div className="fx-heading">
          <h2>
            <Sparkles size={17} aria-hidden="true" />
            미리보기
          </h2>
          <span role="status" aria-atomic="true">
            <span className="sr-only">{name} </span>
            {current ? (
              <strong>
                <Check size={15} aria-hidden="true" />
                사용 중
              </strong>
            ) : owned.includes(id) ? (
              "보유 중"
            ) : null}
          </span>
        </div>
        <button type="button" aria-label={name + " 홈에서 체험"} className="fx-banner" onClick={() => show(true)}>
          <img src={art.homeSrc} alt="" />
          <EffectLayer paused={preview || inventory} />
          <strong>{name}</strong>
          <span>
            <House size={15} />
            홈에서 체험
          </span>
        </button>
        <ExampleCheck key={id} choice={choice} still={still} paused={preview || inventory} />
      </div>
      <div className="fx-products" role="region" aria-label="효과 목록" ref={list}>
        {group(
          "내 효과",
          ids.filter((key) => owned.includes(key)),
        )}
        {group("구매 가능한 효과", available)}
      </div>
      {!preview && action}
      {inventory && (
        <EffectSheet title="내 효과" close={closeInventory}>
          {group("보유한 효과", owned)}
          {play ? (
            <>
              <p>구매한 Google Play 계정으로 복원할 수 있어요.</p>
              <button type="button" className="store-buy" disabled={play.busy} onClick={play.restore}>
                {play.busy ? "확인 중…" : "효과 구매 복원"}
              </button>
              <p role="status">{play.restoreNotice}</p>
            </>
          ) : (
            store && <p>앱을 종료하면 체험한 효과가 초기화돼요.</p>
          )}
        </EffectSheet>
      )}
      {preview && (
        <EffectSheet title={name + " 미리보기"} close={() => show(false)}>
          <EffectHomeTrial art={art} />
          {action}
        </EffectSheet>
      )}
    </PracticeEffect.Provider>
  );
}
