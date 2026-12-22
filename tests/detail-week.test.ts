import { expect, it } from "vitest";
import { describeWeek } from "@/lib/habits/detail-week";
import { WeeklyBook } from "@/lib/habits/weekly";
import { dates } from "@/lib/habits/review";
const start = "2026-12-21",
  today = "2026-12-22";
const book = new WeeklyBook({ entities: {} });
const item = { id: "h", title: "독서", icon: "📚", weekly: false };
const schedule = {
  ...item,
  completed: true,
  alarmEnabled: false,
  timeGroup: "day" as const,
  rating: 0,
  memo: "",
};
const history = { [start]: [schedule], [today]: [schedule] };
const source = { book, history, item, today, schedule };
it("counts two completed days out of seven while preserving today's state", () => {
  expect(describeWeek(source, start)).toMatchObject({
    count: 2,
    target: 7,
    message: "오늘 실천 완료",
    status: "진행 중",
    cells: [1, 1, null, null, null, null, null],
  });
});
it("uses scheduled days, without changing past snapshots or counting future completions", () => {
  const plan = { ...schedule, repeatDays: [1, 3, 5] };
  const data = Object.fromEntries(dates(start).map((day) => [day, [plan]]));
  expect(
    describeWeek({ ...source, history: data, schedule: plan }, start),
  ).toMatchObject({ count: 1, target: 3, message: "오늘은 쉬는 날이에요" });
  expect(
    describeWeek({ ...source, history: data, today: "2026-12-30" }, start),
  ).toMatchObject({ count: 3, target: 3, status: "모두 실천" });
  expect(
    describeWeek({ ...source, history: {}, schedule: undefined }, start),
  ).toMatchObject({ count: null, status: "일정 없음" });
});
