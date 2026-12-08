import { isFreshGuestDemo, isUnconfirmedDemoCompletion } from "../constellation/growth";
import { isScheduled, type History } from "./domain";
import type { State } from "./repository";

/**
 * Read-only history for actual practice statistics. Keep the demo cards in
 * the routine UI, but never treat an untouched prefilled completion as an
 * observation. Use the same provenance/confirmation rule as growth and
 * weekly reflection; do not filter by title, habit ID alone or membership.
 */
export function actualPracticeHistory(history: History, state: State | undefined): History {
  if (!state || !isFreshGuestDemo(state)) return history;

  const actual: History = {};
  for (const [day, records] of Object.entries(history)) {
    const observed = records.filter((habit) => !isUnconfirmedDemoCompletion(state, day, habit));
    // If every entry is an unconfirmed demo, the day has no observed
    // records (not a verified rest day). Preserve genuinely empty snapshots.
    if (records.length > 0 && observed.length === 0) continue;
    actual[day] = observed.length === records.length ? records : observed;
  }
  return actual;
}

type MonthlyPracticeHabit = {
  id: string;
  title: string;
  icon: string;
  completedCount: number;
};

/** Summarize the same actual-history projection used by the calendar.
 * Historical snapshots (including deleted habits) determine eligibility and
 * identity. The latest completed entry in the selected month supplies its label.
 */
export function monthlyPracticeSummary(history: History, year: number, monthIndex: number, today: string) {
  const monthKey = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
  const byHabit = new Map<string, MonthlyPracticeHabit & { latestDay: string }>();
  let recordedDays = 0;
  let ratingCount = 0;
  let ratingSum = 0;
  let totalCompleted = 0;

  for (const [day, habits] of Object.entries(history)) {
    if (day > today || !day.startsWith(monthKey)) continue;
    let completedOnDay = false;
    for (const habit of habits) {
      if (!isScheduled(habit, day)) continue;
      if (habit.rating > 0) {
        ratingCount++;
        ratingSum += habit.rating;
      }
      if (!habit.completed) continue;
      completedOnDay = true;
      totalCompleted++;
      const previous = byHabit.get(habit.id);
      if (!previous || day > previous.latestDay) {
        byHabit.set(habit.id, {
          id: habit.id, title: habit.title, icon: habit.icon,
          completedCount: (previous?.completedCount ?? 0) + 1, latestDay: day,
        });
      } else {
        previous.completedCount++;
      }
    }
    if (completedOnDay) recordedDays++;
  }

  const topHabits: MonthlyPracticeHabit[] = Array.from(byHabit.values())
    .sort((a, b) => b.completedCount - a.completedCount ||
      a.title.localeCompare(b.title, "ko-KR") || a.id.localeCompare(b.id))
    .slice(0, 3)
    .map(({ id, title, icon, completedCount }) => ({ id, title, icon, completedCount }));

  return {
    hasStarted: monthKey <= today.slice(0, 7),
    recordedDays,
    averageRating: ratingCount ? ratingSum / ratingCount : null,
    totalCompleted,
    topHabits,
    otherCompleted: totalCompleted - topHabits.reduce((sum, habit) => sum + habit.completedCount, 0),
  };
}
