import { test, expect } from "vitest";
import { cases } from "./weekly-cases.json";
import { weekStart, validRule, weeklyResult, bonusChange } from "@/lib/habits/weekly-policy";
import { recordDayKey } from "@/lib/habits/record-day";
import { averageRating } from "@/lib/habits/domain";
import { practiceScore } from "@/lib/constellation/growth";
import {
  collectionChoiceStatus,
  observeCommittedCollectionPoints,
} from "@/lib/constellation/collection-choice-policy";

for (const { id, label, input, expected } of cases)
  test(id + " " + label, () => {
    function run() {
      if ("scheduled" in input && input.scheduled !== undefined)
        return {
          ...practiceScore(input.scheduled, input.completed, input.offSchedule, input.goalCounts),
          averageRating: averageRating(input.ratings),
        };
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
