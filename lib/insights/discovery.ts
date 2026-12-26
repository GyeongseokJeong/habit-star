import { gapText, type Link } from "./engine";
import {
  available,
  recovery,
  validWeeks,
  won,
  type WindowData,
} from "./records";

export type Finding = {
  kind: string;
  key: string;
  id: string;
  title: string;
  value: number;
  message: string;
  detail: string;
  pair?: Link;
};
export type Seen = Pick<Finding, "key" | "value" | "kind"> & { week: number };
export const weekNumber = (start: string) =>
  Math.floor(Date.parse(start) / 604800000);
export function discoveries(
  { days, rows }: WindowData,
  signals: Link[],
  recent: Seen[],
) {
  const week = weekNumber(days[0]);
  const out: Finding[] = [];
  for (const pair of signals) {
    const a = rows.find((r) => r.id === pair.a)!,
      b = rows.find((r) => r.id === pair.b)!;
    if (pair.diff == null) continue;
    const ids = [a.id, b.id];
    if (!pair.lag) ids.sort();
    out.push({
      kind: "습관 연관성",
      key: JSON.stringify([pair.lag, ...ids]),
      id: a.id,
      title: a.title + " · " + b.title,
      value: pair.diff,
      pair,
      message:
        (pair.lag ? "다음 날 " : "같은 날 ") +
        (b.rule?.mode === "limit" ? "발생률이 " : "실천율이 ") +
        gapText(pair.diff),
      detail:
        a.title +
        (a.rule?.mode === "limit" ? " 발생 여부" : " 실천 여부") +
        "에 따른 " +
        b.title +
        " 기록 비교",
    });
  }
  for (const h of rows) {
    if (!available(h)) continue;
    function add(kind: string, value: number, message: string, detail: string) {
      out.push({
        kind,
        key: JSON.stringify([kind, h.id]),
        id: h.id,
        title: h.title,
        message,
        detail,
        value,
      });
    }
    const weeks = validWeeks(h);
    if (!h.rule) {
      const cases = recovery(h);
      const n = cases.length,
        fast = cases.filter((x) => x.fast).length;
      if (n >= 5)
        add(
          "다시 시작하는 힘",
          fast / n,
          `쉰 ${n}번 중 ${fast}번 바로 복귀했어요`,
          "다음 예정일에 다시 실천한 횟수예요.",
        );
      else {
        const values = h.values.filter((v) => v !== null);
        if (values.length >= 12 && values.every(Boolean))
          add(
            "꾸준한 실천",
            1,
            `확인한 ${values.length}일 모두 실천했어요`,
            "관찰할 수 없는 날은 제외했어요.",
          );
      }
    } else if (h.rule.mode === "goal") {
      const early = weeks.filter((w) => w.first >= 0 && w.first <= 1),
        late = weeks.filter((w) => w.first >= 2);
      const x = early.filter(won).length,
        y = late.filter(won).length;
      const diff = x / early.length - y / late.length;
      if (weeks.every(won)) {
        const count = weeks.filter((w) => w.hit <= 4).length;
        add(
          "목표를 채운 시점",
          count / weeks.length,
          `${weeks.length}주 모두 달성했어요`,
          `금요일까지 목표를 채운 주는 ${count}주예요.`,
        );
      } else if (
        early.length >= 3 &&
        late.length >= 3 &&
        Math.abs(diff) >= 0.15
      ) {
        add(
          "첫 실천 시점",
          diff,
          `화요일까지 시작한 ${early.length}주 중 ${x}주 달성`,
          `수요일 이후에 시작한 ${late.length}주 중 ${y}주 달성`,
        );
      }
    } else {
      const count = weeks.filter((w) => w.status === "over").length;
      const below = weeks.filter((w) => w.total < w.rule.n).length;
      add(
        "주간 제한",
        count / weeks.length,
        count
          ? `${weeks.length}주 중 ${count}주 한도 초과`
          : `${weeks.length}주 모두 한도를 지켰어요`,
        `한도보다 적었던 주는 ${below}주예요.`,
      );
    }
  }
  const past = recent
    .filter((s) => s.week < week && week - s.week < 3)
    .sort((x, y) => y.week - x.week);
  const rank = (f: Finding) => past.findIndex((s) => s.kind === f.kind);
  const candidates = out
    .filter((f) => {
      const prior = past.find((s) => s.key === f.key);
      return !prior || Math.abs(prior.value - f.value) >= 0.08;
    })
    .sort((a, b) => rank(a) - rank(b));
  const chosen: Finding[] = [];
  for (const f of candidates)
    if (!chosen.some((p) => p.kind === f.kind)) chosen.push(f);
  for (const f of candidates) if (!chosen.includes(f)) chosen.push(f);
  return chosen.slice(0, 3);
}
