"use client";
import { useState, useRef } from "react";
import {
  ChartColumn,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Plus,
  Sparkles,
} from "lucide-react";
import type { Week, WeeklyCommand } from "@/lib/habits/weekly";
import { ruleUnit } from "@/lib/habits/weekly-labels";
import { WeekWelcome } from "./week-welcome";
import { WeekWin } from "./week-win";

function Progress({ week: w }: { week: Week }) {
  const n = w.rule.n;
  return (
    <div className="wk-meter" aria-hidden="true">
      {n <= 7 ? (
        Array.from({ length: n }, (_, k) => (
          <i key={k} className={k < w.count ? "filled" : ""} />
        ))
      ) : (
        <i>
          <span style={{ width: Math.min(100, (100 * w.count) / n) + "%" }} />
        </i>
      )}
    </div>
  );
}
function Goal({ week: w }: { week: Week }) {
  return (
    <div className="wk-row">
      <span className="wk-icon">{w.settings.icon}</span>
      <div className="wk-name">
        {w.settings.title}
        {w.status !== "achieved" && <Progress week={w} />}
      </div>
      <span>
        {w.count} <small>/ {w.rule.n}회</small>
      </span>
      {w.status === "achieved" && (
        <CircleCheck className="wk-gold" size={18} aria-label="달성" />
      )}
    </div>
  );
}
function Limit({ week: w }: { week: Week }) {
  const u = ruleUnit(w.rule);
  const state = w.partial
    ? "첫 주는 기록만"
    : w.status === "over"
      ? "한도 초과"
      : w.count && w.status === "atLimit"
        ? "한도 도달"
        : "";
  return (
    <div className="wk-row">
      <span>{w.settings.icon}</span>
      <div className="wk-name">
        {w.settings.title}
        <small>
          주 {w.rule.n}
          {u} 이하
        </small>
      </div>
      <div className="wk-value">
        {w.count ? w.count + u + " 기록" : "기록 없음"}
        {state && (
          <strong className={state === "한도 초과" ? "wk-over" : ""}>
            {state}
          </strong>
        )}
      </div>
    </div>
  );
}
export function WeekOverview({
  weeks,
  art,
  scope,
  onReview,
  first,
  hasDaily,
  today,
  save,
}: {
  weeks: Week[];
  art: string;
  scope: string;
  onReview: () => void;
  first: boolean;
  hasDaily: boolean;
  today: string;
  save: (cmd: WeeklyCommand) => Promise<void>;
}) {
  const [expanded, setExpanded] = useState(false);
  const goals = weeks.filter((w) => w.rule.mode === "goal");
  const limits = weeks.filter((w) => w.rule.mode === "limit");
  const done = goals.filter((w) => w.status === "achieved");
  const todo = goals.filter((w) => w.status !== "achieved");
  const empty = first && !!goals.length && goals.every((w) => w.count === 0);
  const [saved, setSaved] = useState<{ habit: string; target: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const record = async (w?: Week) => {
    if (lock.current || (!w && !saved)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      if (w) {
        const id = crypto.randomUUID();
        await save({
          type: "add",
          habit: w.habit,
          day: today,
          id,
          firstProof: w.proof,
        });
        setSaved({ habit: w.habit, target: id });
      } else if (saved) {
        await save({ type: "undo", day: today, ...saved });
        setSaved(null);
      }
    } catch {
      setError("저장하지 못했어요. 최신 기록을 확인해 주세요.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const hero = {
    backgroundImage: `linear-gradient(90deg,#20223af7,#16192eae 64%,transparent),url("${art}")`,
  };
  const last = todo.length === 1 ? todo[0] : null;
  return (
    <div className="wk-wrap">
      <div className="wk-scroll">
        {!!done.length && !todo.length && (
          <WeekWin week={done[0].start} art={art} scope={scope} />
        )}
        {empty && (
          <div className="wk-hero" style={hero}>
            <div>
              <h3>첫 별을 밝혀볼까요?</h3>
              <p>
                오늘 실천한 목표 옆의
                <br />
                동그라미를 눌러 주세요.
              </p>
            </div>
          </div>
        )}
        {first && !empty && !!todo.length && (
          <WeekWelcome start={todo[0].start} art={art} />
        )}
        {!first && !!todo.length && (
          <div className="wk-hero" style={hero}>
            <div
              className="wk-ring"
              style={{
                background: `conic-gradient(#f3c684 ${(done.length / goals.length) * 100}%, #ffffff35 0)`,
              }}
            >
              <span>
                {done.length}
                <small>/ {goals.length}</small>
              </span>
            </div>
            <div>
              <h3>
                주간 목표 <em>{done.length}개 달성</em>
              </h3>
              <p>
                {last
                  ? `${last.settings.title} ${last.rule.n - last.count}회면 이번 주 목표를 모두 달성해요.`
                  : "이번 주도 차근차근 이어가요."}
              </p>
            </div>
          </div>
        )}
        {saved && !empty && (
          <div className="wk-first" role="status">
            <Sparkles size={18} />첫 실천을 기록했어요!
            <button disabled={busy} onClick={() => void record()}>
              실행 취소
            </button>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        {!!todo.length && (
          <h3>{empty ? "나의 주간 목표" : "진행 중인 목표"}</h3>
        )}
        {empty
          ? todo.map((w) => (
              <div key={w.habit} className="wk-row">
                <span className="wk-icon">{w.settings.icon}</span>
                <div className="wk-name">
                  {w.settings.title}
                  <small>주 {w.rule.n}회</small>
                </div>
                <button
                  className="wk-record"
                  disabled={busy}
                  aria-label={w.settings.title + " 첫 실천 기록하기"}
                  onClick={(e) => {
                    if (e.detail <= 1) void record(w);
                  }}
                >
                  <span>{!w.rule.once && <Plus size={15} />}</span>
                </button>
              </div>
            ))
          : todo.map((w) => <Goal key={w.habit} week={w} />)}
        {!!done.length && (
          <>
            <button
              className="wk-fold"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              <CircleCheck size={18} className="wk-gold" />
              달성한 목표 {done.length}개<ChevronDown size={18} />
            </button>
            {expanded && done.map((w) => <Goal key={w.habit} week={w} />)}
          </>
        )}
        {!!limits.length && (
          <>
            <h3>제한 습관</h3>
            <div className="wk-limits">
              {limits.map((w) => (
                <Limit key={w.habit} week={w} />
              ))}
            </div>
          </>
        )}
      </div>
      {(!first || hasDaily) && (
        <button className="wk-primary" onClick={onReview}>
          <ChartColumn size={20} />
          {first ? "일일 습관 돌아보기" : "최근 4주 돌아보기"}
          <ChevronRight size={18} />
        </button>
      )}
    </div>
  );
}
