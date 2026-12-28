import { StageTrial } from "./qa-stage";
import React, { useState } from "react";
import { useEffectTrial } from "./qa-effects";
import type { PlanPreview } from "../../components/insights";
import { access, FREE_HABIT_LIMIT, type PlayReceipt } from "../../lib/insights/plus";
import { entityKey, type Entity, type Habit, type History } from "../../lib/habits/domain";
import { addCalendarDays as shift } from "../../lib/habits/record-day";
import { WeeklyBook, WEEKLY, type Fact } from "../../lib/habits/weekly";
import { weekStart } from "../../lib/habits/weekly-policy";

// This module is reachable only in Android test bundles. No storage, billing or sync.
type Plan = "new" | "existing" | "plus";
const freeLabel = `무료 ${FREE_HABIT_LIMIT}개`;
export function previewPolicy(plan: Plan) {
  const receipt: PlayReceipt = {
    start: 2,
    installed: plan === "existing" ? 1 : 2,
    owned: plan === "plus",
    state: plan === "plus" ? "owned" : "ready",
    price: "3,900원",
  };
  return { ...access(receipt), price: receipt.price, canBuy: false };
}

export function useQaPreview(): PlanPreview {
  const [plan, select] = useState<Plan>("new");
  const [sample, showSample] = useState(false);
  const upgrade = () => select("plus");
  const effects = useEffectTrial();
  return {
    effects,
    plus: {
      ...previewPolicy(plan), busy: false, checking: false, notice: "",
      restore: undefined, buy: upgrade,
    },
    sample: sample ? exampleRecords : undefined,
    controls: (
      <section data-qa-plus="qa-plan-switch-v1" aria-label="QA 이용권 테스트" style={{ marginBottom: 12 }}>
        <div className="in-between">
          <b style={{ color: "var(--accent)", fontSize: 13 }}>QA · 결제 없음</b>
          <button type="button" aria-pressed={sample} onClick={() => showSample(!sample)}>
            {sample ? "내 기록으로 돌아가기" : "예시 기록 보기"}
          </button>
        </div>
        <div className="in-segments" role="group" aria-label="테스트 이용권">
          {([["new", freeLabel], ["existing", "기존 무료"], ["plus", "플러스"]] as const)
            .map(([id, label]) => (
              <button type="button" key={id} aria-pressed={plan === id} onClick={() => select(id)}>
                {label}
              </button>
            ))}
        </div>
        <p role="status" style={{ marginTop: 6, fontSize: 13 }}>
          {sample ? "읽기 전용 예시 · 저장 안 됨" : "내 기록"} · {plan === "plus" ? "플러스 무제한" : plan === "existing" ? "기존 사용자 무제한" : `신규 사용자 ${freeLabel}`}
        </p>
        <StageTrial />
      </section>
    ),
    checkout: (
      <button type="button" className="in-cta" onClick={upgrade}>
        플러스로 전환 · 결제 없음
      </button>
    ),
  };
}

// Build temporary inputs, never insert sample habits into the user's repository.
// 25 weeks cover both 24-week windows. The normal projection and engine run unchanged.
export function exampleRecords(today: string) {
  const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const settings = (n: number, title: string, icon: string) => ({
    id: id(n), title, icon, timeGroup: "day" as const, alarmEnabled: false,
  });
  const daily = (n: number, title: string, icon: string): Habit => ({
    ...settings(n, title, icon), rating: 0, memo: "", completed: false,
  });
  // Three daily/scheduled habits plus the weekly goal and limit. Keep a
  // scheduled habit for the 24-week view and a daily baseline for observation.
  const habits: Habit[] = [
    { ...daily(1, "아침 산책", "🌿"), repeatDays: [1, 2, 3, 4, 5] },
    daily(2, "물 한 잔", "💧"),
    daily(3, "하루 돌아보기", "🌙"),
  ];
  const goal = settings(5, "주 3일 운동", "🏃");
  const limit = settings(6, "야식 줄이기", "🍜");
  const start = shift(weekStart(today), -175);
  const history: History = {};
  const entities: Record<string, Entity> = {};
  let seq = 100;
  function add(f: Fact) {
    const key = entityKey("days", "", f.day);
    const row = entities[key] ??= {
      kind: "days", key, id: "", day: f.day, data: { [WEEKLY]: {} }, deleted: false, version: 1,
    };
    (row.data[WEEKLY] as Record<string, Fact>)[f.id] = f;
  }
  const stamp = (habit: string, day: string, recorded = day) => ({
    id: id(++seq), habit, day, seq, zone: "UTC", at: recorded + "T12:00:00Z",
  });
  add({ ...stamp(goal.id, start), type: "define", settings: goal, rule: { mode: "goal", once: true, n: 3 } });
  add({ ...stamp(limit.id, start), type: "define", settings: limit, rule: { mode: "limit", once: true, n: 2 } });
  let seed = 372;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < 175; i++) {
    const day = shift(start, i), w = Math.floor(i / 7), d = i % 7;
    const walk = d < 5 && random() < .5;
    const completed = [walk, random() < (walk ? .93 : .07), true];
    history[day] = habits.map((h, index) => ({ ...h, completed: completed[index] }));
    const workouts = [[0, 2, 4], [1, 4, 6], [3, 5], [2, 4, 6]][w % 4];
    const snacks = [[5], [2, 4, 6], [], [1, 6]][w % 4];
    if (workouts.includes(d)) add({ ...stamp(goal.id, day), type: "practice", add: true, remove: [] });
    if (snacks.includes(d)) add({ ...stamp(limit.id, day), type: "practice", add: true, remove: [] });
  }
  const unconfirmed = new WeeklyBook({ entities });
  for (let w = 0; w < 25; w++) {
    const week = unconfirmed.week(limit.id, shift(start, 7 * w), today)!;
    if (week.count <= 2) add({
      ...stamp(limit.id, week.end, shift(week.end, 1)), type: "confirm", proof: week.proof,
    });
  }
  return { habits, history, book: new WeeklyBook({ entities }) };
}
