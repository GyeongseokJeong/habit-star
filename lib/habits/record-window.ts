import {
  validDay,
  entityKey,
  view,
  same,
  isScheduled,
  type DailyRecordPatch,
  type Entity,
  type Change,
} from "./domain";
import { addCalendarDays as shift } from "./record-day";
import type { State } from "./repository";

// Arguments are civil record days (05:00), never elapsed milliseconds.
export function editable(day: string, today: string) {
  return validDay(day) && (day === today || day === shift(today, -1));
}
export const confirmationDeadline = (start: string) => shift(start, 8);

export function dailyCorrection(
  state: State,
  today: string,
  expected: Entity,
  patch: DailyRecordPatch,
): Change[] {
  const { day, id } = expected;
  const key = entityKey("habit_entries", id, day);
  const base = state.entities[key];
  if (
    !editable(day, today) ||
    !base ||
    base.deleted ||
    !isScheduled(view([base], day)[0], day)
  )
    throw Error("record_locked");
  if (
    !same(base, expected) ||
    state.conflicts.some(
      (c) =>
        !c.resolved &&
        c.operation.changes.some(
          (x) => x.key === key || (x.day === day && x.kind === "days"),
        ),
    )
  )
    throw Error("record_stale");
  const { completed, memo, rating } = patch;
  if (
    typeof completed !== "boolean" ||
    typeof memo !== "string" ||
    !Number.isInteger(rating) ||
    rating < 0 ||
    rating > 5
  )
    throw Error("invalid_record");
  const data = {
    ...base.data,
    completed,
    memo,
    rating: completed ? rating : 0,
  };
  return same(data, base.data)
    ? []
    : [{ key, id, day, base, kind: "habit_entries", data, deleted: false }];
}
