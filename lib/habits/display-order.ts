import { recordClockMinutes } from "./record-day.js";
/**
 * Presentation-only ordering for the routine list and upcoming preview.
 *
 * Unfinished habits stay above completed habits; within either group:
 *  - earlier configured time within the 05:00 record day first, even if that time has already passed;
 *  - no configured time ("자유롭게") last;
 *  - matching times preserve the source/registration order.
 *
 * Never changes persisted positions, records, or the meaning of a due time.
 */
export function sortHabitsForDisplay<T extends { scheduledTime?: string; anytime?: boolean }>(
  habits: readonly T[],
  isCompleted: (habit: T) => boolean = () => false,
): T[] {
  return habits
    .map((habit, index) => ({ habit, index }))
    .sort((a, b) => {
      const completionOrder =
        Number(isCompleted(a.habit)) - Number(isCompleted(b.habit));
      if (completionOrder) return completionOrder;

      // Reminders never pull a flexible habit ahead of the active routine.
      if (a.habit.anytime || b.habit.anytime)
        return Number(!!a.habit.anytime) - Number(!!b.habit.anytime) || a.index - b.index;
      const first = a.habit.scheduledTime || "";
      const second = b.habit.scheduledTime || "";
      if (!first && second) return 1;
      if (first && !second) return -1;
      // After-midnight times follow the preceding evening.
      if (first !== second) return recordClockMinutes(first) - recordClockMinutes(second);

      return a.index - b.index;
    })
    .map(({ habit }) => habit);
}
