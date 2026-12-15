import { addCalendarDays as shift } from "./record-day";
import { weekStart } from "./weekly-policy";
import { WeeklyBook } from "./weekly";
import type { Snapshot } from "./repository";

export const WEEKLY_CLOSE = "weekly-close-v1";
export type WeeklyAlarm = {
  id: string;
  title: string;
  alarmEnabled: true;
  scheduledTime: string;
  eligibleDays: string[];
  weeklyClose?: boolean;
};

/** Separate sources keep weekly goals out of daily wrap-ups. One anonymous close per week. */
export function weeklyAlarms({ state, day }: Pick<Snapshot, "state" | "day">): WeeklyAlarm[] {
  const book = new WeeklyBook(state);
  const alarms = new Map<string, WeeklyAlarm>();
  if (!book.complete || !day || !book.definitions.size) return [];
  const closes = new Map<string, string>();
  for (let offset = 0; offset < 8; offset++) {
    const date = shift(day, offset);
    const start = weekStart(date);
    for (const w of book.weeks(start, date)) {
      const { alarmEnabled, scheduledTime, repeatDays, title, id } = w.settings;
      if (!alarmEnabled || !scheduledTime) continue;
      if (w.rule.mode === "goal") {
        if (
          w.status === "achieved" ||
          (repeatDays && !repeatDays.includes(new Date(date + "T12:00Z").getUTCDay())) ||
          (date === day && book.daily(id, date)?.count)
        )
          continue;
        const item = alarms.get(id) ?? {
          id,
          title,
          alarmEnabled: true,
          scheduledTime,
          eligibleDays: [] as string[],
        };
        item.eligibleDays.push(date);
        alarms.set(id, item);
      } else if (date === start) {
        const previous = book.week(id, shift(start, -7), date);
        if (previous?.status !== "pending") continue;
        const time = closes.get(start);
        const order = (s: string) => (s < "05:00" ? "1" + s : "0" + s);
        if (!time || order(scheduledTime) < order(time)) closes.set(start, scheduledTime);
      }
    }
  }
  const result = [...alarms.values()];
  for (const [date, scheduledTime] of closes)
    result.push({
      id: result.some((a) => a.weeklyClose) ? WEEKLY_CLOSE + "-" + date : WEEKLY_CLOSE,
      title: "지난주 기록 확인",
      alarmEnabled: true,
      scheduledTime,
      eligibleDays: [date],
      weeklyClose: true,
    });
  return result;
}
