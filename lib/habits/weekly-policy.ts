import { addCalendarDays } from "./record-day";

export type Rule = { mode: "goal" | "limit"; once: boolean; n: number };
export type Phase = "open" | "firstClosed" | "closed" | "expired";

export function weekStart(day: string): string {
  const weekday = new Date(day + "T12:00:00Z").getUTCDay();
  return addCalendarDays(day, -((weekday + 6) % 7));
}

export function validRule({ mode, once, n }: Rule) {
  return (
    (mode === "goal" || mode === "limit") &&
    typeof once === "boolean" &&
    Number.isSafeInteger(n) &&
    n >= (mode === "goal" ? 1 : 0) &&
    n <= (once ? (mode === "goal" ? 7 : 6) : 99)
  );
}

// Keep historical facts, including over-target totals from older clients.
// New local writes can reduce those totals or edit a memo, never increase them.
export function exceedsWeeklyGoal(rule: Rule, total: number, delta: number) {
  return rule.mode === "goal" && delta > 0 && total + delta > rule.n;
}

export function weeklyResult({
  mode,
  count,
  n,
  phase,
  confirmed,
}: Pick<Rule, "mode" | "n"> & { count: number; phase: Phase; confirmed: boolean }) {
  const status =
    mode === "goal"
      ? count >= n
        ? "achieved"
        : phase === "open"
          ? "progress"
          : phase === "firstClosed"
            ? "exempt"
            : "missed"
      : phase === "firstClosed"
        ? "exempt"
        : count > n
          ? "over"
          : phase === "open"
            ? count === n
              ? "atLimit"
              : "within"
            : confirmed
              ? "confirmed"
              : phase === "expired"
                ? "unconfirmed"
                : "pending";
  return { status, eligible: Number(status === "confirmed") } as const;
}

export function weeklyBonus(validIds: Iterable<string>) {
  return Math.min(3, new Set(validIds).size);
}

export function bonusChange(before: Iterable<string>, after: Iterable<string>) {
  const bonus = weeklyBonus(after);
  return { bonus, delta: bonus - weeklyBonus(before) };
}
