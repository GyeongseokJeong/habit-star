import { describe, expect, it } from "vitest";
import { BASE_COLLECTIONS } from "@/lib/constellation/collections";
import {
  claimReleasedCollection, collectionChoiceStatus, initialCollectionChoiceState,
  observeCommittedCollectionPoints, type CollectionChoiceState,
} from "@/lib/constellation/collection-choice-policy";

// Synthetic IDs are not releases and are never shipped art or runtime entries.
const release = ["phoenix-fixture", "moon-fixture", "dragon-fixture"];
const at = (points: number) => observeCommittedCollectionPoints(initialCollectionChoiceState(), points);

describe("first permanent choice at 600, then every 200 committed points", () => {
  it.each([[0, 0, 600], [199, 0, 600], [200, 0, 600], [399, 0, 600], [400, 0, 600],
    [599, 0, 600], [600, 1, 800], [601, 1, 800], [799, 1, 800], [800, 2, 1000],
    [999, 2, 1000], [1000, 3, 1200], [5400, 25, 5600]])("at %i grants %i choices, next at %i", (points, count, next) => {
    expect(collectionChoiceStatus(at(points))).toEqual({ earnedChoices: count, usedChoices: 0, availableChoices: count, nextChoiceAt: next });
  });

  it("keeps all three basics free and no earned releases in today's app", () => {
    const initial = at(600);
    expect(BASE_COLLECTIONS.map(c => c.id)).toEqual(["deer", "whale", "worldtree"]);
    for (const { id } of BASE_COLLECTIONS) expect(claimReleasedCollection(initial, id, []).status).toBe("already-owned");
    expect(claimReleasedCollection(initial, release[0], []).status).toBe("not-released");
    expect(collectionChoiceStatus(initial).availableChoices).toBe(1);
  });

  it("allows arbitrary release order without spending growth points or switching themes", () => {
    const initial = at(800);
    const first = claimReleasedCollection(initial, release[2], release);
    expect(first.status).toBe("claimed");
    expect(first.state).toEqual({ highestCommittedPoints: 800, ownedEarnedIds: [release[2]] });
    expect(initial.ownedEarnedIds).toEqual([]);
    expect(claimReleasedCollection(first.state, release[2], release).status).toBe("already-owned");
    const second = claimReleasedCollection(first.state, release[0], release);
    expect(second.status).toBe("claimed");
    expect(collectionChoiceStatus(second.state)).toEqual({ earnedChoices: 2, usedChoices: 2, availableChoices: 0, nextChoiceAt: 1000 });
    expect(claimReleasedCollection(second.state, release[1], release).status).toBe("no-choice");
  });

  it("keeps an unused opportunity and permanent ownership after a valid record is corrected", () => {
    const state = observeCommittedCollectionPoints(at(800), 198);
    expect(state.highestCommittedPoints).toBe(800);
    const acquired = claimReleasedCollection(state, release[1], release).state;
    expect(observeCommittedCollectionPoints(acquired, 0)).toEqual(acquired);
    expect(collectionChoiceStatus(acquired).availableChoices).toBe(1);
    expect(collectionChoiceStatus(observeCommittedCollectionPoints(acquired, 1000)).availableChoices).toBe(2);
  });

  it("counts distinct owned extra IDs, including unavailable ones, and rejects over-quota claims", () => {
    const imported: CollectionChoiceState = { highestCommittedPoints: 600, ownedEarnedIds: ["retired-fixture", "retired-fixture", "deer", release[0]] };
    expect(collectionChoiceStatus(imported)).toEqual({ earnedChoices: 1, usedChoices: 2, availableChoices: 0, nextChoiceAt: 1000 });
    expect(claimReleasedCollection(imported, release[1], release).status).toBe("no-choice");
    expect(observeCommittedCollectionPoints(imported, 800).ownedEarnedIds).toEqual(["retired-fixture", release[0]]);
  });

  it("does not infer availability from points or an approved art entry alone", () => {
    expect(claimReleasedCollection(at(599), release[0], release).status).toBe("no-choice");
    expect(claimReleasedCollection(at(10000), "unreleased-fixture", release).status).toBe("not-released");
    expect(claimReleasedCollection(at(10000), "__proto__", ["__proto__"]).status).toBe("not-released");
  });

  it.each([-1, NaN, Infinity, 200.5, Number.MAX_SAFE_INTEGER + 1])("rejects invalid committed points %s", points => {
    expect(() => at(points)).toThrow(RangeError);
    expect(() => collectionChoiceStatus({ highestCommittedPoints: points, ownedEarnedIds: [] })).toThrow(RangeError);
  });

  it("rejects malformed persisted IDs instead of silently freeing choices", () => {
    expect(() => collectionChoiceStatus({ highestCommittedPoints: 200, ownedEarnedIds: ["__proto__"] })).toThrow();
    expect(collectionChoiceStatus(at(Number.MAX_SAFE_INTEGER)).nextChoiceAt).toBeNull();
  });
});
