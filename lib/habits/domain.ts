export type TimeGroup = "morning" | "day" | "night";
export type Habit = {
  id: string;
  title: string;
  icon: string;
  // Keep the legacy period for older clients. With anytime, scheduledTime
  // is only a reminder clock and never determines which tab owns the habit.
  timeGroup: TimeGroup;
  anytime?: boolean;
  scheduledTime?: string;
  repeatDays?: number[];
  alarmEnabled: boolean;
  completed: boolean;
  rating: number;
  memo: string;
};
export type HabitSettingsPatch = Pick<
  Habit,
  | "title"
  | "icon"
  | "timeGroup"
  | "anytime"
  | "repeatDays"
  | "scheduledTime"
  | "alarmEnabled"
>;
export type DailyRecordPatch = Pick<Habit, "rating" | "completed" | "memo">;

export function applyHabitSettings(
  habit: Habit,
  patch: HabitSettingsPatch,
): Habit {
  return {
    ...habit,
    title: patch.title,
    icon: patch.icon,
    timeGroup: patch.timeGroup,
    anytime: patch.anytime,
    repeatDays: patch.repeatDays,
    scheduledTime: patch.scheduledTime,
    alarmEnabled: patch.alarmEnabled,
  };
}

export function applyDailyRecord(habit: Habit, patch: DailyRecordPatch): Habit {
  return {
    ...habit,
    rating: patch.rating,
    completed: patch.completed,
    memo: patch.memo,
  };
}

export type History = Record<string, Habit[]>;
export type Kind = "habits" | "habit_entries" | "days";
export type Payload = Record<string, unknown>;
export type Entity = {
  key: string;
  kind: Kind;
  id: string;
  day: string;
  data: Payload;
  version: number;
  deleted: boolean;
};
export type Change = {
  key: string;
  kind: Kind;
  id: string;
  day: string;
  base: Entity | null;
  data: Payload;
  deleted: boolean;
  seed?: boolean;
};
export type Operation = {
  id: string;
  createdAt?: string;
  changes: Change[];
  conflictId?: string;
  supersedesOperationId?: string;
};
export type Conflict = {
  id: string;
  operation: Operation;
  remote: Entity[];
  resolved: boolean;
};
export const legacyKeys = [
  "byeolharu_v1_habits",
  "byeolharu_v1_history",
  "byeolharu_v1_day",
  "byeolharu_v1_theme",
] as const;
export function dateKey(date: Date, timezone?: string) {
  if (!timezone)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return ["year", "month", "day"]
    .map((type) => parts.find((p) => p.type === type)!.value)
    .join("-");
}
export function validDay(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number(s.slice(0, 4)) < 1) return false;
  const date = new Date(`${s}T12:00:00Z`);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === s
  );
}
export function isHabit(v: unknown): v is Habit {
  if (!v || typeof v !== "object") return false;
  const h = v as Habit;
  return (
    typeof h.id === "string" &&
    !!h.id &&
    typeof h.title === "string" &&
    typeof h.icon === "string" &&
    ["morning", "day", "night"].includes(h.timeGroup) &&
    (h.anytime === undefined || typeof h.anytime === "boolean") &&
    Number.isInteger(h.rating) &&
    h.rating >= 0 &&
    h.rating <= 5 &&
    typeof h.completed === "boolean" &&
    typeof h.alarmEnabled === "boolean" &&
    typeof h.memo === "string" &&
    (h.repeatDays === undefined ||
      (Array.isArray(h.repeatDays) &&
        h.repeatDays.length >= 1 &&
        h.repeatDays.length <= 7 &&
        new Set(h.repeatDays).size === h.repeatDays.length &&
        h.repeatDays.every(
          (day) => Number.isInteger(day) && day >= 0 && day <= 6,
        ))) &&
    (h.scheduledTime === undefined ||
      (typeof h.scheduledTime === "string" &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(h.scheduledTime)))
  );
}
export function isScheduled(habit: Habit, day: string): boolean {
  return (
    habit.repeatDays === undefined ||
    habit.repeatDays.includes(new Date(`${day}T12:00:00Z`).getUTCDay())
  );
}
export function stats(habits: Habit[], day?: string) {
  const scheduled = day ? habits.filter((h) => isScheduled(h, day)) : habits;
  const completed = scheduled.filter((h) => h.completed).length;
  return {
    completed,
    rate: scheduled.length
      ? Math.round((completed / scheduled.length) * 100)
      : 0,
  };
}
export const entityKey = (kind: Kind, id: string, day = "") =>
  `${kind}:${day}:${id}`;
export function definition(h: Habit, position: number): Payload {
  return {
    title: h.title,
    icon: h.icon,
    timeGroup: h.timeGroup,
    // Explicit false is required for a pending switch back to a fixed period:
    // an omitted key would let an older pull resurrect the previous true.
    ...(h.anytime !== undefined && { anytime: h.anytime }),
    scheduledTime: h.scheduledTime ?? null,
    ...(h.repeatDays === undefined ? {} : { repeatDays: h.repeatDays }),
    alarmEnabled: h.alarmEnabled,
    position,
  };
}
export function entry(h: Habit, position: number): Payload {
  return {
    ...definition(h, position),
    completed: h.completed,
    rating: h.rating,
    memo: h.memo,
  };
}
export function view(entities: Entity[], day: string): Habit[] {
  return entities
    .filter((e) => e.kind === "habit_entries" && e.day === day && !e.deleted)
    .sort(
      (a, b) =>
        Number(a.data.position) - Number(b.data.position) ||
        a.id.localeCompare(b.id),
    )
    .map(
      (e) =>
        ({
          id: e.id,
          ...e.data,
          scheduledTime: e.data.scheduledTime ?? undefined,
        }) as Habit,
    );
}
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const x = a as Payload,
    y = b as Payload;
  return (
    Object.keys(x).length === Object.keys(y).length &&
    Object.keys(x).every((k) => same(x[k], y[k]))
  );
}
export const scheduleFields = ["timeGroup", "anytime", "scheduledTime", "alarmEnabled"] as const;

/** A reminder clock on an anytime habit must not become a fixed appointment
 * when two devices submit different schedules based on the same revision. */
export function anytimeScheduleConflict(base: Payload, local: Payload, remote: Payload): boolean {
  if (base.anytime !== true && local.anytime !== true && remote.anytime !== true) return false;
  const differs = (a: Payload, b: Payload) => scheduleFields.some(k => !same(a[k], b[k]));
  return differs(base, local) && differs(base, remote) && differs(local, remote);
}

// Mirror private.merge in PostgreSQL. The RPC is authoritative for sync.
export function merge(
  base: Payload,
  local: Payload,
  remote: Payload,
): Payload | null {
  if (anytimeScheduleConflict(base, local, remote)) return null;
  const result = { ...remote };
  for (const k of new Set([...Object.keys(base), ...Object.keys(local)])) {
    if (same(base[k], local[k])) continue;
    const group = k === "completed" || k === "rating" ? ["completed", "rating"] : [k];
    if (
      group.some((f) => !same(base[f], remote[f])) &&
      group.some((f) => !same(local[f], remote[f]))
    )
      return null;
    if (k === "anytime" && !(k in local)) delete result[k];
    else result[k] = local[k];
  }
  return result;
}
