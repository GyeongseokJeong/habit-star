import { describe, expect, it } from "vitest";
import {
  HABIT_ICONS,
  QUICK_TEMPLATES,
  QUICK_HABIT_ICONS,
  TEMPLATE_GROUPS,
} from "../lib/habits/habit-templates";
import { scheduledTimeGroup } from "../lib/habits/habit-editor-time";
import { validRule } from "../lib/habits/weekly-policy";

describe("habit catalog", () => {
  const templates = Object.values(TEMPLATE_GROUPS).flat();
  it("keeps the original shortcuts, distinct icons and recognizable templates", () => {
    expect(QUICK_TEMPLATES.map((t) => t.title)).toEqual([
      "독서 20분",
      "물 마시기",
      "10분 산책",
    ]);
    expect(HABIT_ICONS.slice(0, 5)).toEqual(QUICK_HABIT_ICONS);
    expect(new Set(HABIT_ICONS).size).toBe(66);
    expect(HABIT_ICONS).toHaveLength(66);
    expect(new Set(templates.map((t) => t.title)).size).toBe(45);
    expect(templates).toHaveLength(45);
    for (const t of templates) expect(HABIT_ICONS).toContain(t.icon);
  });
  it("uses valid schedules and goals, with no reminder time for limits", () => {
    for (const t of templates) {
      if (t.rule) expect(validRule(t.rule)).toBe(true);
      if (t.rule) expect(t.anytime).toBe(true);
      if (t.anytime) expect(t.scheduledTime).toBeUndefined();
      else expect(scheduledTimeGroup(t.scheduledTime)).toBe(t.timeGroup);
    }
  });
  it("separates the days smoking or drinking occurred from the positive everyday alternatives", () => {
    const [smoking, drinking, moderation, ...days] =
      TEMPLATE_GROUPS["금연·금주"];
    for (const t of [smoking, drinking])
      expect(t.rule).toEqual({ mode: "limit", once: true, n: 0 });
    expect(moderation.rule).toEqual({ mode: "limit", once: true, n: 2 });
    expect(days.map((t) => t.title)).toEqual([
      "담배 없이 보낸 하루",
      "술 없이 보낸 하루",
    ]);
    expect(days.every((t) => !t.rule && t.anytime && !t.scheduledTime)).toBe(
      true,
    );
  });
});
