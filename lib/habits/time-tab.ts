import type { TimeGroup } from "./domain";

export const TIME_GROUP_LABELS = { morning: "아침", day: "낮", night: "저녁" } as const satisfies Record<TimeGroup, string>;

type Routine = { timeGroup: TimeGroup; anytime?: boolean };
export type RoutinePeriod = TimeGroup | "anytime";
export function routinePeriod(habit: Routine): RoutinePeriod {
  return habit.anytime ? "anytime" : habit.timeGroup;
}

export function visibleInRoutine(habit: Routine, tab: string): boolean {
  if (tab === "anytime") return !!habit.anytime;
  return tab === "all" || tab === "matrix" || habit.anytime === true || habit.timeGroup === tab;
}

/** The user's configured time zone takes priority over the device time zone. */
export function currentTimeGroup(now: Date, timezone?: string): TimeGroup {
  const hour = timezone
    ? Number(
        new Intl.DateTimeFormat("en-GB", {
          timeZone: timezone,
          hour: "2-digit",
          hourCycle: "h23",
        }).format(now),
      )
    : now.getHours();

  if (hour >= 5 && hour < 11) return "morning";
  if (hour >= 11 && hour < 17) return "day";
  return "night";
}

/** Prefer a useful list on launch; never strand the user in an empty time tab. */
export function initialRoutineTab(
  now: Date,
  scheduledHabits: ReadonlyArray<Routine>,
  timezone?: string,
): "all" | TimeGroup {
  const current = currentTimeGroup(now, timezone);
  return scheduledHabits.some((habit) => routinePeriod(habit) === current)
    ? current
    : "all";
}

/** A cloud pull can complete before today's recurring entries are materialized. */
export function startupDataReady(
  member: boolean,
  snapshot: { day: string; history: Record<string, unknown>; state: { hydrated?: boolean } },
): boolean {
  return !member || (
    snapshot.state.hydrated === true &&
    Object.prototype.hasOwnProperty.call(snapshot.history, snapshot.day)
  );
}

/**
 * Show only pending habits from time groups that have already ended today.
 * Night spans midnight: from 00:00–04:59, the record day's morning/day have ended.
 * Callers pass today's scheduled habits only; no stored records are changed.
 */
export function countEarlierPendingHabits<T extends Routine & { completed: boolean }>(
  tab: "all" | RoutinePeriod | "matrix",
  scheduledHabits: ReadonlyArray<T>,
  localHour: number,
  isCompleted: (habit: T) => boolean = (habit) => habit.completed,
): number {
  if (!Number.isInteger(localHour) || localHour < 0 || localHour > 23) return 0;
  const lateNight = localHour < 5;
  const includeMorning = (tab === "day" || tab === "night") && (localHour >= 11 || lateNight);
  const includeDay = tab === "night" && (localHour >= 17 || lateNight);
  if (!includeMorning && !includeDay) return 0;

  return scheduledHabits.filter((habit) =>
    !habit.anytime && ((includeMorning && habit.timeGroup === "morning") ||
      (includeDay && habit.timeGroup === "day")) &&
    !isCompleted(habit)
  ).length;
}

/**
 * Count other time groups' still-scheduled habits after this tab is complete.
 * Includes upcoming periods, but never previews their habit cards here.
 */
export function countOtherPendingHabits<T extends Routine & { completed: boolean }>(
  tab: "all" | RoutinePeriod | "matrix",
  scheduledHabits: ReadonlyArray<T>,
  isCompleted: (habit: T) => boolean = (habit) => habit.completed,
): number {
  if (tab === "all" || tab === "matrix") return 0;
  return scheduledHabits.filter((habit) => !visibleInRoutine(habit, tab) && !isCompleted(habit)).length;
}
