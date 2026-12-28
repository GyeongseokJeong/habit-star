import React, { useEffect, useRef, useState } from "react";
import { Check, Droplets, Sparkles, Waves, X } from "lucide-react";
import { CheckSparkles, playCheckSparkles } from "./check-sparkles";
import {
  basicEffect,
  EffectLayer,
  effects,
  PracticeEffect,
  strengths,
  type EffectChoice,
  type EffectId,
  type EffectTrial,
} from "./practice-effect";

// Keep rain and the free sparkles visually distinct even without colour.
function EffectIcon({ id }: { id: EffectId }) {
  if (id === "basic") return <Sparkles size={21} />;
  if (id === "aurora") return <Waves size={21} />;
  const paths = {
    rain: "M16 8v10m-5-5h10M7 5v6m-3-3h6m15 2v5m-2-2.5h4M7 16v6m8 0v5m8-9v5",
    meteor: "M26 5L14 17m4-12L7 16m19-3-9 9M11 16l1.5 4.5L17 22l-4.5 1.5L11 28l-1.5-4.5L5 22l4.5-1.5z",
    petals:
      "M15 15C8 13 6 9 9 5c4 0 7 4 6 10zm3-1c0-6 4-8 8-7 0 5-3 8-8 7zm0 3c6-1 10 3 9 7-6 1-9-3-9-7zm-3 1c1 6-1 9-6 10-2-4 1-9 6-10zm-3-2C8 20 4 19 3 15c2-3 6-3 9 1z",
  };
  return (
    <svg
      viewBox="0 0 32 32"
      width="26"
      height="26"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[id]} />
    </svg>
  );
}
const ids = Object.keys(effects) as EffectId[];

function ExampleCheck() {
  return (
    <button
      type="button"
      className="fx-check"
      onClick={(event) => playCheckSparkles(event.currentTarget)}
    >
      <i aria-hidden="true">
        <Droplets size={21} />
      </i>
      <b>
        물 한 잔 마시기<small>체크해서 효과 보기</small>
      </b>
      <span aria-hidden="true">
        <Check size={17} />
      </span>
      <CheckSparkles />
    </button>
  );
}

function EffectSheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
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

export function StoreEffects({
  trial,
  homeCard,
  inventory,
  closeInventory,
}: {
  trial?: EffectTrial;
  homeCard: React.ReactNode;
  inventory: boolean;
  closeInventory: () => void;
}) {
  const active = trial?.active ?? basicEffect;
  const owned = trial?.owned ?? ["basic"];
  const [choice, select] = useState<EffectChoice>(active);
  const [preview, show] = useState(false);
  const [notice, announce] = useState("");
  const { id, strength } = choice;
  const current = id === active.id && strength === active.strength;
  const name = effects[id].name;
  const selectItem = (key: EffectId) => {
    select(key === active.id ? active : { id: key, strength: "보통" });
    announce("");
  };
  function row(key: EffectId) {
    return (
      <button
        type="button"
        key={key}
        className="fx-row"
        aria-pressed={key === id}
        onClick={() => {
          selectItem(key);
          if (inventory) closeInventory();
        }}
      >
        <i data-effect={key} aria-hidden="true">
          <EffectIcon id={key} />
        </i>
        <b>
          {effects[key].name}
          <small>{effects[key].description}</small>
        </b>
        <strong data-current={key === active.id}>
          {key === active.id ? "사용 중" : owned.includes(key) ? "보유 중" : "900원"}
        </strong>
      </button>
    );
  }
  return (
    <PracticeEffect.Provider value={choice}>
      <section className="fx-banner" aria-label="효과 미리보기">
        <small>효과 미리보기</small>
        <h2>{name}</h2>
        <EffectLayer />
      </section>
      <ExampleCheck />
      {id === "basic" ? (
        <p className="fx-basic">기본 체크 효과와 별자리 반짝임은 무료예요.</p>
      ) : (
        <div className="fx-power">
          <b>효과 강도</b>
          <div role="group" aria-label="효과 강도">
            {strengths.map((value) => (
              <button
                type="button"
                key={value}
                aria-pressed={strength === value}
                onClick={() => {
                  select({ id, strength: value });
                  announce("");
                }}
              >
                {value}
              </button>
            ))}
          </div>
        </div>
      )}
      <section className="fx-list" aria-label="효과 목록">
        {ids.map(row)}
      </section>
      <footer className="fx-footer">
        <button className="store-buy" type="button" onClick={() => show(true)}>
          내 홈에서 미리보기
        </button>
        <p role="status">
          {notice ||
            (trial
              ? "QA · 미리보기에서 결제 없이 구매와 적용을 체험해요"
              : "미리보기만 가능해요 · 판매 준비 중")}
        </p>
      </footer>
      {inventory && (
        <EffectSheet title="내 효과" close={closeInventory}>
          {owned.map(row)}
          {trial && <p>앱을 종료하면 체험한 효과가 초기화돼요.</p>}
        </EffectSheet>
      )}
      {preview && (
        <EffectSheet title={name + " 미리보기"} close={() => show(false)}>
          <div className="fx-home" inert>
            {homeCard}
          </div>
          <ExampleCheck />
          <p role="status">
            {id !== "basic" && strength + " · "}
            {current
              ? "현재 사용 중"
              : owned.includes(id)
                ? "보유 중"
                : trial
                  ? "1회 구매 · 900원"
                  : "판매 준비 중"}
          </p>
          {!current &&
            trial?.action(choice, () => {
              show(false);
              announce(name + " 효과를 홈에 적용했어요.");
            })}
        </EffectSheet>
      )}
    </PracticeEffect.Provider>
  );
}
