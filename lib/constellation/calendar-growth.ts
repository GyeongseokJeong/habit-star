import type { State } from "../habits/repository";
import type { ConstellationGrowth } from "./growth";
import { allocateCollectionGrowth } from "./collection-attribution";
import {
  collectionAccess,
  resolveCollection,
  collectionArt,
} from "./collections";
import { getConstellationStage } from "./art";

export function calendarGrowth(
  state: State,
  growth: ConstellationGrowth,
  period: string,
  today: string,
) {
  const first = period + (period.length === 4 ? "-01-01" : "-01");
  const days = growth.days.filter(
    (d) => d.day <= today && d.day.slice(0, period.length) <= period,
  );
  const earned = days.filter((d) => d.day >= first);
  const sum = (group: typeof days) => group.reduce((n, d) => n + d.points, 0);
  const ranges = new Map<string, { from: string; to: string }[]>();
  let previous = "";
  function record(day: string, owner: string) {
    const runs = ranges.get(owner) ?? [];
    if (owner === previous && runs.length) runs[runs.length - 1].to = day;
    else runs.push({ from: day, to: day });
    ranges.set(owner, runs);
    previous = owner;
  }
  const project = (group: typeof days, visit?: typeof record) =>
    allocateCollectionGrowth(
      { state, day: group.at(-1)?.day ?? first },
      {
        days: group,
        totalPoints: sum(group),
        totalCompletedHabits: group.reduce((n, d) => n + d.completedHabits, 0),
      },
      visit,
    ).pointsByCollection;
  const total = project(days),
    delta = project(earned, record);
  const { owned } = collectionAccess(state.collectionOwnedIds ?? []);
  const items = Object.entries(delta)
    .filter(([, points]) => points > 0)

    .map(([id, points]) => {
      const collection = resolveCollection(id, owned);
      const before = getConstellationStage(total[id] - points).stage;
      const art = collectionArt(
        collection,
        getConstellationStage(total[id]).stage,
      );
      return {
        id,
        ranges: ranges.get(id)!,
        points,
        before,
        art,
        label: collection.id === id ? collection.label : "컬렉션",
        remaining: art.max === null ? 0 : art.max + 1 - total[id],
      };
    })
    .sort(
      (a, b) =>
        b.points - a.points ||
        (period.length === 4
          ? b.art.stage - b.before - (a.art.stage - a.before)
          : 0) ||
        b.ranges.at(-1)!.to.localeCompare(a.ranges.at(-1)!.to) ||
        a.id.localeCompare(b.id),
    );
  return { points: sum(earned), items };
}

/** Items already have the same points ordering as the recap detail. */
export function archiveArt(
  items: ReturnType<typeof calendarGrowth>["items"],
  annual: boolean,
) {
  return annual ? items[0] : items.find((item) => item.art.stage > item.before);
}
