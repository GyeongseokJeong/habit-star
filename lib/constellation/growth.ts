import { WeeklyBook } from "../habits/weekly";
import { isScheduled, validDay, type Habit } from "../habits/domain";
import { getConstellationStage } from "./art";
import type { Snapshot, State } from "../habits/repository";
import { allocateCollectionGrowth } from "./collection-attribution";

/** Apply the approved hybrid policy from this record day, not the device's
 * wall clock or app installation time. Finished earlier days keep V3.2
 * scoring; all devices compute the same total from the same records. */
export const HYBRID_GROWTH_START_DAY = "2026-12-08";

export type GrowthDay = { day: string; completedHabits: number; points: number };
export type ConstellationGrowth = {
  totalPoints: number;
  totalCompletedHabits: number;
  days: GrowthDay[];
};

/** Only the automatically seeded guest demo—not real legacy imported data. */
export function isFreshGuestDemo(state: Pick<State, "migration">): boolean {
  const raw = state.migration?.backup.raw;
  return !!raw && [
    "byeolharu_v1_habits", "byeolharu_v1_history", "byeolharu_v1_day",
  ].every((key) => raw[key] == null);
}

export function isUnconfirmedDemoCompletion(state: State, day: string, habit: Habit): boolean {
  if (!isFreshGuestDemo(state)) return false;
  const baseline = state.migration?.entities.find(
    (entity) =>
      entity.kind === "habit_entries" && entity.day === day &&
      entity.id === habit.id && entity.data.completed === true &&
      !entity.deleted,
  );
  if (!baseline) return false;
  if (state.demoConfirmedDailyEntryKeys?.includes(baseline.key)) return false;
  // Backward compatibility: before explicit confirmations were tracked,
  // a changed rating/completed state is evidence of deliberate practice.
  return habit.completed === baseline.data.completed &&
    habit.rating === baseline.data.rating;
}

/** Daily absolute completion and scheduled completion-rate tiers. A voluntary
 * off-schedule completion counts toward absolute practice, but cannot inflate
 * the scheduled numerator or create an artificial 100% on a rest day. */
export function hybridPoints(completed: number, scheduled: number, scheduledCompleted: number): number {
  if (completed === 0) return 0;
  // Compare exact integer ratios: no rounding to a displayed percentage.
  if (completed >= 5 || (scheduled > 0 && scheduledCompleted * 10 >= scheduled * 7)) return 3;
  if (completed >= 3 || (scheduled > 0 && scheduledCompleted * 2 >= scheduled)) return 2;
  return 1;
}

/**
 * Derived from dated entry snapshots; no state writes. Today overrides a
 * stale history copy. Prior days use their own saved repeatDays, never the
 * current habit definitions. Count distinct IDs and verified completions only.
 */
export function calculateConstellationGrowth(
  snapshot: Pick<Snapshot, "day" | "habits" | "history" | "state">,
): ConstellationGrowth {
  const currentDayIsValid = validDay(snapshot.day);
  const book = new WeeklyBook(snapshot.state);
  const dayKeys = Object.keys(snapshot.history);
  if (currentDayIsValid && !Object.hasOwn(snapshot.history, snapshot.day)) dayKeys.push(snapshot.day);
  dayKeys.sort();
  const days: GrowthDay[] = [];
  let totalPoints = 0;
  let totalCompletedHabits = 0;
  for (const day of dayKeys) {
    if (!validDay(day)) continue;
    const habits = currentDayIsValid && day === snapshot.day
      ? snapshot.habits : snapshot.history[day];
    const completed = new Set<string>();
    const scheduled = new Set<string>();
    const hybrid = day >= HYBRID_GROWTH_START_DAY;
    let scheduleKnown = true;
    for (const habit of habits) {
      if (!habit.id || (habit.completed === true && isUnconfirmedDemoCompletion(snapshot.state, day, habit))) continue;
      // Legacy null (omitted repeat days) means daily, as with undefined.
      // Malformed repeat metadata must not throw or award a false rate bonus.
      if (hybrid) {
        const repeatDays = habit.repeatDays;
        if (repeatDays == null) scheduled.add(habit.id);
        else if (Array.isArray(repeatDays) && repeatDays.length > 0 &&
          repeatDays.every(value => Number.isInteger(value) && value >= 0 && value <= 6)) {
          if (isScheduled(habit, day)) scheduled.add(habit.id);
        } else {
          // An unknown denominator could grant an undeserved rate bonus.
          // Preserve real absolute completions even while rate is unavailable.
          scheduleKnown = false;
        }
      }
      if (habit.completed === true) {
        completed.add(habit.id);
      }
    }
    const { goals, bonus } = book.growth(day);
    for (const id of goals.keys()) { completed.delete(id); scheduled.delete(id); }
    const completedHabits = completed.size + goals.size;
    let points = Math.min(3, completedHabits);
    if (hybrid) {
      let scheduledCompleted = 0;
      for (const id of scheduled) if (completed.has(id)) scheduledCompleted++;
      points = practiceScore(scheduled.size, scheduledCompleted, completed.size - scheduledCompleted, goals.values(), scheduleKnown).growthPoints;
    }
    points += bonus;
    days.push({ day, completedHabits, points });
    totalPoints += points;
    totalCompletedHabits += completedHabits;
  }
  return { totalPoints, totalCompletedHabits, days };
}

/** Only an actual newly completed habit can earn a celebratory Stage transition. */
export function earnedStageFromCompletion(
  snapshot: Pick<Snapshot, "day" | "habits" | "history" | "state">,
  visibleHabits: Habit[],
  updatedHabit: Habit,
): number | null {
  const current = visibleHabits.find((habit) => habit.id === updatedHabit.id);
  if (!current || current.completed || !updatedHabit.completed) return null;
  const beforeSnapshot = { ...snapshot, habits: visibleHabits };
  const afterSnapshot = { ...snapshot, habits: visibleHabits.map(habit => habit.id === updatedHabit.id ? updatedHabit : habit) };
  const beforeGrowth = allocateCollectionGrowth(snapshot, calculateConstellationGrowth(beforeSnapshot));
  const afterGrowth = allocateCollectionGrowth(snapshot, calculateConstellationGrowth(afterSnapshot));
  // A switch after practice must not celebrate a stage for the displayed
  // collection when its growth belongs to a different, frozen owner.
  if (beforeGrowth.todayOwner !== beforeGrowth.selectedId) return null;
  const before = beforeGrowth.pointsByCollection[beforeGrowth.selectedId] ?? 0;
  const after = afterGrowth.pointsByCollection[beforeGrowth.selectedId] ?? 0;
  const stage = getConstellationStage(after).stage;
  return stage > getConstellationStage(before).stage ? stage : null;
}

export function practiceScore(scheduled: number, completed: number, offSchedule: number,
  goalCounts: Iterable<number>, scheduleKnown = true) {
  let goals = 0;
  for (const count of goalCounts) if (count > 0) goals++;
  const uniquePractices = completed + offSchedule + goals;
  const denominator = scheduleKnown ? scheduled + goals : 0;
  return {
    uniquePractices,
    growthFraction: denominator ? [completed + goals, denominator] : null,
    calendarFraction: scheduled ? [completed, scheduled] : null,
    growthPoints: hybridPoints(uniquePractices, denominator, completed + goals),
  };
}
