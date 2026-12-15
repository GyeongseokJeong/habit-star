import { test, expect } from "vitest";
import { cases } from "./weekly-cases.json";
import { weekStart, validRule, weeklyResult, bonusChange } from "@/lib/habits/weekly-policy";
import { recordDayKey } from "@/lib/habits/record-day";
import { stats, type Habit } from "@/lib/habits/domain";
import { practiceScore } from "@/lib/constellation/growth";
import {
  collectionChoiceStatus,
  observeCommittedCollectionPoints,
} from "@/lib/constellation/collection-choice-policy";

for (const { id, label, input, expected } of cases)
  test(id + " " + label, () => {
    function run() {
      if ("scheduled" in input && input.scheduled !== undefined) {
        const { scheduled, completed, offSchedule, goalCounts, ratings } = input;
        const habits = Array.from({ length: scheduled }, (_, i): Habit => ({
          id: String(i), title: "습관", timeGroup: "morning", icon: "🌱", alarmEnabled: false,
          completed: i < completed, rating: ratings[i] ?? 0, memo: "",
        }));
        // Older rating values must not contribute a metric or change completion.
        expect(stats(habits)).toEqual({
          completed, rate: scheduled ? Math.round((completed / scheduled) * 100) : 0,
        });
        return practiceScore(scheduled, completed, offSchedule, goalCounts);
      }
      if (input.once !== undefined)
        return { valid: validRule(input as Parameters<typeof validRule>[0]) };
      if (input.phase) return weeklyResult(input as Parameters<typeof weeklyResult>[0]);
      if (input.beforeValidIds) return bonusChange(input.beforeValidIds, input.afterValidIds);
      if (input.total !== undefined)
        return {
          lifetimeChoices: collectionChoiceStatus(
            observeCommittedCollectionPoints(
              {
                highestCommittedPoints: input.highestMilestone,
                ownedEarnedIds: [],
              },
              input.total,
            ),
          ).earnedChoices,
        };
      if (input.instant) {
        const recordDay = recordDayKey(new Date(input.instant), input.zone);
        return { recordDay, weekStart: weekStart(recordDay) };
      }
      throw Error(id);
    }
    expect(run()).toEqual(expected);
  });
