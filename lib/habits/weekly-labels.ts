import type { Rule } from "./weekly-policy";

export const ruleUnit = (rule: Rule) =>
  rule.mode === "limit" && rule.once ? "일" : "회";
export const ruleLabel = (rule: Rule | null, title?: string) => {
  if (!rule) return "요일 지정";
  const bound = rule.mode === "goal" ? " 이상" : rule.n === 0 ? "" : " 이하";
  const activity = rule.mode === "limit" && title && limitActivity(title);
  const action = activity
    ? activity + (rule.once ? "한 날 기록" : "할 때마다 기록")
    : rule.once
      ? "하루 한 번"
      : "하루 여러 번";
  return `주 ${rule.n}${ruleUnit(rule)}${bound} · ${action}`;
};

// A limit records an occurrence, even if its title describes abstinence.
export function limitActivity(title: string) {
  if (/^(금연|흡연|담배 피우기|흡연 줄이기)$/.test(title.trim())) return "흡연";
  if (/^(금주|절주|음주|음주 줄이기|술 마시기)$/.test(title.trim()))
    return "음주";
  return "";
}
