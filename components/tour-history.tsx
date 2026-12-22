import { useMemo, useState } from "react";
import type { Entity } from "@/lib/habits/domain";
import { WEEKLY, WeeklyBook, type Fact } from "@/lib/habits/weekly";
import { ruleLabel } from "@/lib/habits/weekly-labels";
import { HabitDetail } from "./habit-detail";

const item = {
  id: "00000000-0000-4000-8000-000000000000",
  title: "근력 운동",
  icon: "🏋️",
  weekly: true,
};
const rule = { mode: "goal", n: 3, once: true } as const;
const today = "2026-12-22";

// Use the real weekly projection, with no repository, account or clock dependency.
function sampleBook() {
  const entities: Record<string, Entity> = {};
  const dates = [
    "2026-11-30",
    "2026-12-01",
    "2026-12-03",
    "2026-12-07",
    "2026-12-09",
    "2026-12-11",
    "2026-12-14",
    "2026-12-16",
    "2026-12-21",
  ];
  dates.forEach((day, i) => {
    const id = "00000000-0000-4000-8000-" + String(i + 1).padStart(12, "0");
    const base = {
      id,
      day,
      habit: item.id,
      seq: i + 1,
      at: day + "T12:00:00+09:00",
      zone: "Asia/Seoul",
    };
    const fact: Fact =
      i === 0
        ? {
            ...base,
            type: "define",
            rule,
            settings: {
              id: item.id,
              title: item.title,
              icon: item.icon,
              timeGroup: "day",
              alarmEnabled: false,
            },
          }
        : { ...base, type: "practice", add: true, remove: [] };
    entities[day] = {
      key: day,
      kind: "days",
      id: day,
      day,
      version: 1,
      deleted: false,
      data: { [WEEKLY]: { [id]: fact } },
    };
  });
  return new WeeklyBook({ entities });
}

export function HistoryExample() {
  const source = useMemo(
    () => ({ item, today, book: sampleBook(), history: {} }),
    [],
  );
  const [day, select] = useState(today);
  return (
    <HabitDetail
      readOnly
      source={source}
      day={day}
      select={select}
      title={item.title}
      description={ruleLabel(rule)}
    />
  );
}
