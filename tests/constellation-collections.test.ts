import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import catalog from "@/lib/constellation/collection-assets.json";
import { CONSTELLATION_ART, getConstellationStage } from "@/lib/constellation/art";
import {
  collectionArt, createCollectionRegistry, DEFAULT_COLLECTION, resolveCollection, BASE_COLLECTIONS, getBaseCollections, collectionAccess, RELEASED_EARNED_COLLECTION_IDS,
  type CollectionAssetEntry,
} from "@/lib/constellation/collections";
import { StarlitHero } from "@/components/starlit-hero";
import { ConstellationCollectionGallery } from "@/components/constellation-collection-selector";
import { ConstellationCollectionAcquisition } from "@/components/constellation-collection-acquisition";
import { StarlightCardPreview } from "@/components/starlight-card-preview";

const alternate: CollectionAssetEntry = {
  ...catalog.collections[0],
  id: "fixture",
  label: "검증용 컬렉션",
  approval: "synthetic test fixture",
  stages: catalog.collections[0].stages.map(row => ({
    ...row,
    portrait: { ...row.portrait, path: `assets/fixture/portrait-${row.stage}.webp` },
    home: { ...row.home, path: `assets/fixture/home-${row.stage}.webp` },
  })),
};
const registry = createCollectionRegistry([catalog.collections[0], alternate]);

describe("collection visual projection, independent of growth", () => {
  it("preserves every legacy stage, portrait and home path", () => {
    for (const stage of CONSTELLATION_ART) {
      const image = collectionArt(DEFAULT_COLLECTION, stage.stage);
      expect(image).toMatchObject({ stage: stage.stage, title: stage.title, min: stage.min,
        max: stage.max, width: stage.width, height: stage.height, src: stage.src });
      expect(image.homeSrc).toBe(`/assets/home-constellation/stage-0${stage.stage}.webp`);
      expect(DEFAULT_COLLECTION.id).toBe("deer");
    }
  });

  it.each([0, 6, 7, 19, 20, 49, 50, 99, 100, 199, 200, 400])(
    "uses identical stage thresholds for every visual collection at %i points", points => {
      const stage = getConstellationStage(points);
      for (const collection of [...registry, resolveCollection("worldtree")]) {
        expect(collectionArt(collection, stage.stage)).toMatchObject({
          stage: stage.stage, title: stage.title, min: stage.min, max: stage.max,
        });
      }
    },
  );

  it("resolves the approved worldtree collection with six distinct home and portrait paths", () => {
    const tree = resolveCollection("worldtree");
    expect(tree.id).toBe("worldtree");
    expect(tree.label).toBe("세계수");
    expect(tree.stages).toHaveLength(6);
    for (const stage of tree.stages) {
      const name = `stage-0${stage.stage}.webp`;
      expect(stage.src).toBe(`/assets/constellation-collections/worldtree/portraits/${name}`);
      expect(stage.homeSrc).toBe(`/assets/constellation-collections/worldtree/home/${name}`);
    }
    expect(resolveCollection(null).id).toBe("deer");
  });

  it("ignores unknown or unavailable preferences and rejects incomplete/duplicate collections", () => {
    expect(resolveCollection(null, registry).id).toBe("deer");
    expect(resolveCollection("whale", registry).id).toBe("deer");
    expect(resolveCollection("__proto__", registry).id).toBe("deer");
    expect(resolveCollection("fixture", registry).id).toBe("fixture");
    expect(() => createCollectionRegistry([alternate, alternate])).toThrow();
    expect(() => createCollectionRegistry([{ ...alternate, stages: alternate.stages.slice(1) }])).toThrow();
    expect(() => createCollectionRegistry([{ ...alternate, approval: "" }])).toThrow();
    expect(() => createCollectionRegistry([{ ...alternate, approved: false }])).toThrow();
    expect(() => resolveCollection(null, [])).toThrow();
  });

  it("never treats approval of a future artwork as an ownership grant", () => {
    expect(BASE_COLLECTIONS.map(item => item.id)).toEqual(["deer", "whale", "worldtree"]);
    expect(getBaseCollections(registry).map(item => item.id)).toEqual(["deer"]);
    expect(resolveCollection("fixture", getBaseCollections(registry)).id).toBe("deer");
  });

  it("selects the same collection on the hero and unlocked card preview", () => {
    const selected = resolveCollection("fixture", registry);
    const hero = renderToStaticMarkup(createElement(StarlitHero, {
      points: 50, streak: 0, collection: selected, onViewConstellation() {},
    }));
    expect(hero).toContain("/assets/fixture/home-4.webp");
    expect(hero).not.toContain("/assets/home-constellation/");
    const preview = renderToStaticMarkup(createElement(StarlightCardPreview, {
      points: 50, selectedStage: 2, collection: selected, completedHabits: 50, streak: 2,
    }));
    expect(preview).toContain("portrait-2.webp");
    expect(preview).not.toContain("portrait-4.webp");
    expect(preview).not.toContain("/assets/constellation/stage-02");
  });

  it("renders only owned collections, current-stage wide images and selection status", () => {
    const props = { collection: registry[1], async onChoose() {}, storageUnavailable: true, pointsByCollection: { fixture: 50, deer: 0 }, totalPoints: 50, todayOwner: "" };
    const html = renderToStaticMarkup(createElement(ConstellationCollectionGallery, { ...props, collections: registry }));
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain("검증용 컬렉션");
    expect(html).toContain("2개 보유");
    expect(html).toContain("다시 시도해 주세요");
    expect(html).toContain("/assets/fixture/home-4.webp");
    expect(html).not.toContain("/assets/fixture/portrait-4.webp");
    expect(html).not.toContain("앞으로 만날 컬렉션");
    expect(html).not.toContain("미획득");
  });

  it("hides all acquisition UI until both a choice and a released unowned candidate exist, keeping shared progress", () => {
    const base = { collection: registry[0], collections: [registry[0]], pointsByCollection: { deer: 50 }, todayOwner: "", async onChoose() {}, async onClaim() { return "claimed" as const; } };
    for (const props of [
      { totalPoints: 599, availableCollections: [registry[1]] },
      { totalPoints: 600, availableCollections: [] },
      { totalPoints: 600, availableCollections: [registry[1]], ownedEarnedIds: ["another"] },
      { totalPoints: 600, availableCollections: [registry[1]], claimEnabled: false },
    ]) {
      const html = renderToStaticMarkup(createElement(ConstellationCollectionGallery, { ...base, ...props }));
      expect(html).not.toContain("새 컬렉션 획득하기");
      expect(html).not.toContain("검증용 컬렉션");
      expect(html).not.toContain("앞으로 만날 컬렉션");
      expect(html).toContain('role="progressbar"');
    }
    const html = renderToStaticMarkup(createElement(ConstellationCollectionGallery, {
      ...base, totalPoints: 640, availableCollections: [registry[1]],
    }));
    expect(html).toContain("새 컬렉션 획득하기");
    expect(html).toContain("획득 기회 1회");
    expect(html).toContain("선택 가능 1개");
    expect(html).toContain("160점");
    expect(html).not.toContain("/assets/fixture/");
    expect(collectionAccess([], registry, RELEASED_EARNED_COLLECTION_IDS).available).toEqual([]);
    expect(collectionAccess([], registry, ["fixture"]).available.map(c => c.id)).toEqual(["fixture"]);
    expect(collectionAccess(["fixture"], registry, ["fixture"]).available).toEqual([]);
    expect(collectionAccess(["fixture"], registry, []).owned.map(c => c.id)).toEqual(["deer", "fixture"]);
  });

  it("acquisition is a first encounter with Stage 1 only and never exposes the final art or a stage label", () => {
    const html = renderToStaticMarkup(createElement(ConstellationCollectionAcquisition, {
      collection: registry[1], onUse() {}, onLater() {},
    }));
    expect(html).toContain("/assets/fixture/portrait-1.webp");
    expect(html).not.toContain("/assets/fixture/portrait-6.webp");
    expect(html).not.toContain("STAGE");
    expect(html).not.toContain("점");
    expect(html).toContain("획득 완료");
    expect(html).toContain("새 컬렉션 사용하기");
    expect(html).toContain("나중에");
  });
});
