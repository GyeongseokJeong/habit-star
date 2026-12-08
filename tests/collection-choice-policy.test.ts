import { describe, expect, it } from "vitest";
import { BASE_COLLECTIONS } from "@/lib/constellation/collections";
import {
  claimReleasedCollection, collectionChoiceStatus, initialCollectionChoiceState,
  observeCommittedCollectionPoints, type CollectionChoiceState,
} from "@/lib/constellation/collection-choice-policy";

// Synthetic IDs are not releases and are never shipped art or runtime entries.
const release = ["phoenix-fixture", "moon-fixture", "dragon-fixture"];
const at = (points: number) => observeCommittedCollectionPoints(initialCollectionChoiceState(), points);

describe("permanent choice every 200 committed points", () => {
  it.each([[0, 0, 200], [199, 0, 200], [200, 1, 400], [201, 1, 400], [399, 1, 400],
    [400, 2, 600], [600, 3, 800], [5400, 27, 5600]])("at %i grants %i choices, next at %i", (points, count, next) => {
    expect(collectionChoiceStatus(at(points))).toEqual({ earnedChoices: count, usedChoices: 0, availableChoices: count, nextChoiceAt: next });
  });

  it("keeps all three basics free and no earned releases in today's app", () => {
    const initial = at(200);
    expect(BASE_COLLECTIONS.map(c => c.id)).toEqual(["deer", "whale", "worldtree"]);
    for (const { id } of BASE_COLLECTIONS) expect(claimReleasedCollection(initial, id, []).status).toBe("already-owned");
    expect(claimReleasedCollection(initial, release[0], []).status).toBe("not-released");
    expect(collectionChoiceStatus(initial).availableChoices).toBe(1);
  });

  it("allows arbitrary release order without spending growth points or switching themes", () => {
    const initial = at(400);
    const first = claimReleasedCollection(initial, release[2], release);
    expect(first.status).toBe("claimed");
    expect(first.state).toEqual({ highestCommittedPoints: 400, ownedEarnedIds: [release[2]] });
    expect(initial.ownedEarnedIds).toEqual([]);
    expect(claimReleasedCollection(first.state, release[2], release).status).toBe("already-owned");
    const second = claimReleasedCollection(first.state, release[0], release);
    expect(second.status).toBe("claimed");
    expect(collectionChoiceStatus(second.state)).toEqual({ earnedChoices: 2, usedChoices: 2, availableChoices: 0, nextChoiceAt: 600 });
    expect(claimReleasedCollection(second.state, release[1], release).status).toBe("no-choice");
  });

  it("keeps an unused opportunity and permanent ownership after a valid record is corrected", () => {
    const state = observeCommittedCollectionPoints(at(400), 198);
    expect(state.highestCommittedPoints).toBe(400);
    const acquired = claimReleasedCollection(state, release[1], release).state;
    expect(observeCommittedCollectionPoints(acquired, 0)).toEqual(acquired);
    expect(collectionChoiceStatus(acquired).availableChoices).toBe(1);
    expect(collectionChoiceStatus(observeCommittedCollectionPoints(acquired, 600)).availableChoices).toBe(2);
  });

  it("counts distinct owned extra IDs, including unavailable ones, and rejects over-quota claims", () => {
    const imported: CollectionChoiceState = { highestCommittedPoints: 200, ownedEarnedIds: ["retired-fixture", "retired-fixture", "deer", release[0]] };
    expect(collectionChoiceStatus(imported)).toEqual({ earnedChoices: 1, usedChoices: 2, availableChoices: 0, nextChoiceAt: 600 });
    expect(claimReleasedCollection(imported, release[1], release).status).toBe("no-choice");
    expect(observeCommittedCollectionPoints(imported, 400).ownedEarnedIds).toEqual(["retired-fixture", release[0]]);
  });

  it("does not infer availability from points or an approved art entry alone", () => {
    expect(claimReleasedCollection(at(199), release[0], release).status).toBe("no-choice");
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
