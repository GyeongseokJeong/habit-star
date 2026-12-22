import { useState, type ReactNode } from "react";
import { ruleUnit, limitActivity } from "@/lib/habits/weekly-labels";
import { validRule, type Rule } from "@/lib/habits/weekly-policy";

export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];
const REPEAT_PRESETS = [
  { label: "매일", days: WEEKDAYS },
  { label: "평일", days: WEEKDAYS.slice(0, 5) },
  { label: "주말", days: WEEKDAYS.slice(5) },
];

export function RepeatFields({
  title,
  rule,
  onMode,
  updateRule,
  selectedDays,
  onDays,
  alarmDays,
  widget,
  onWidget,
  partialWeek,
  children,
}: {
  title: string;
  rule: Rule | null;
  onMode: (mode: "daily" | Rule["mode"]) => void;
  updateRule: (patch: Partial<Rule>) => void;
  selectedDays: number[];
  onDays: (days: number[]) => void;
  alarmDays?: boolean;
  widget: boolean;
  onWidget: (enabled: boolean) => void;
  partialWeek: boolean;
  children?: ReactNode;
}) {
  const mode = rule?.mode ?? "daily";
  const max = rule?.once ? (mode === "goal" ? 7 : 6) : 99;
  const min = mode === "goal" ? 1 : 0;
  const activity = mode === "limit" ? limitActivity(title) : "";

  const matchesPreset = (days: number[]) =>
    WEEKDAYS.filter((day) => selectedDays.includes(day)).join() === days.join();

  const [customDays, setCustomDays] = useState(
    () => !REPEAT_PRESETS.some(({ days }) => matchesPreset(days)),
  );
  return (
    <>
      <fieldset className="wh-mode">
        <legend>반복 방식</legend>
        <div className="segmented">
          {(["daily", "goal", "limit"] as const).map((key, i) => (
            <button
              key={key}
              type="button"
              aria-pressed={mode === key}
              className={mode === key ? "selected" : ""}
              onClick={() => onMode(key)}
            >
              {["요일 지정", "주간 목표", "주간 제한"][i]}
            </button>
          ))}
        </div>
        {rule && (
          <>
            <div className="wh-step">
              <button
                type="button"
                aria-label="횟수 줄이기"
                disabled={rule.n <= min}
                onClick={() => updateRule({ n: rule.n - 1 })}
              >
                −
              </button>
              <label>
                주{" "}
                <input
                  aria-label="주간 횟수"
                  type="number"
                  min={min}
                  max={max}
                  value={Number.isFinite(rule.n) ? rule.n : ""}
                  onChange={(e) => updateRule({ n: e.target.valueAsNumber })}
                />
                {ruleUnit(rule)}{" "}
                {mode === "goal" ? "목표" : rule.n === 0 ? "" : "이하"}
              </label>
              <button
                type="button"
                aria-label="횟수 늘리기"
                disabled={rule.n >= max}
                onClick={() => updateRule({ n: rule.n + 1 })}
              >
                +
              </button>
            </div>
            <label>
              <input
                type="checkbox"
                checked={rule.once}
                onChange={(e) => updateRule({ once: e.target.checked })}
              />
              하루 한 번만 인정
            </label>
            <small>
              {!validRule(rule)
                ? min + "~" + max + ruleUnit(rule) + " 범위로 설정해 주세요."
                : mode === "goal"
                  ? "요일에 관계없이 목표를 채우면 이번 주는 완료예요."
                  : activity
                    ? activity +
                      (rule.once ? "한 날만 기록해요." : "할 때마다 기록해요.")
                    : "실제 횟수를 기록하고 다음 주에 직접 확인해요."}
            </small>
            {mode === "limit" && (
              <>
                {partialWeek && (
                  <small>첫 주에는 기록만 하고 다음 주부터 평가해요.</small>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={widget}
                    onChange={(e) => onWidget(e.target.checked)}
                  />
                  홈 위젯에 이 제한 습관 표시
                </label>
              </>
            )}
          </>
        )}
        {children}
      </fieldset>
      {(!rule || (rule.mode === "goal" && alarmDays)) && (
        <fieldset className="habit-editor-repeat">
          <legend>{rule ? "알림 요일" : "반복 요일"}</legend>
          <div className="segmented repeat-presets">
            {REPEAT_PRESETS.map(({ label, days }) => (
              <button
                type="button"
                key={label}
                className={!customDays && matchesPreset(days) ? "selected" : ""}
                aria-pressed={!customDays && matchesPreset(days)}
                onClick={() => {
                  setCustomDays(false);
                  onDays([...days]);
                }}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              className={customDays ? "selected" : ""}
              aria-pressed={customDays}
              aria-expanded={customDays}
              onClick={() => setCustomDays(true)}
            >
              직접 선택
            </button>
          </div>
          {customDays && (
            <div
              className="repeat-weekdays"
              role="group"
              aria-label="반복할 요일"
            >
              {WEEKDAYS.map((day, index) => (
                <button
                  type="button"
                  key={day}
                  className={selectedDays.includes(day) ? "selected" : ""}
                  aria-label={
                    [
                      "월요일",
                      "화요일",
                      "수요일",
                      "목요일",
                      "금요일",
                      "토요일",
                      "일요일",
                    ][index]
                  }
                  aria-pressed={selectedDays.includes(day)}
                  onClick={() => {
                    const selected = selectedDays;
                    const next = selected.includes(day)
                      ? selected.filter((value) => value !== day)
                      : WEEKDAYS.filter(
                          (value) => selected.includes(value) || value === day,
                        );
                    if (next.length) onDays(next);
                  }}
                >
                  {["월", "화", "수", "목", "금", "토", "일"][index]}
                </button>
              ))}
            </div>
          )}
        </fieldset>
      )}
    </>
  );
}
