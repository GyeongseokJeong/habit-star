import releases from "./collection-releases.json";
import catalog from "./collection-assets.json";
import { CONSTELLATION_ART, type ConstellationStageNumber } from "./art";

/** Legacy unscoped preference key; V4.4 never uses it as growth or account ownership evidence. */
export const COLLECTION_PREFERENCE_KEY = "byeolharu_constellation_collection_v1";
export const DEFAULT_COLLECTION_ID = "deer";

type ImageAsset = { path: string; width: number; height: number; sha256: string };
export type CollectionAssetEntry = {
  id: string;
  label: string;
  description?: string;
  approved: boolean;
  approval: string;
  stages: readonly {
    stage: number;
    portrait: ImageAsset;
    home: ImageAsset;
    original: ImageAsset;
    homeOriginal?: ImageAsset;
  }[];
};

export type CollectionArtwork = {
  stage: ConstellationStageNumber;
  title: string;
  min: number;
  max: number | null;
  width: number;
  height: number;
  src: string;
  homeSrc: string;
  homeWidth: number;
  homeHeight: number;
};
export type ConstellationCollection = {
  id: string;
  label: string;
  description?: string;
  stages: readonly CollectionArtwork[];
};

/** Only fully approved, build-verified entries are included in the shipped catalog. */
export function createCollectionRegistry(entries: readonly CollectionAssetEntry[]): ConstellationCollection[] {
  const ids = new Set<string>();
  return entries.map((entry) => {
    if (typeof entry.id !== "string" || !/^[a-z][a-z0-9-]{0,63}$/.test(entry.id) || ids.has(entry.id) ||
        !entry.label.trim() || entry.approved !== true || !entry.approval.trim() || entry.stages.length !== 6) {
      throw new Error("Invalid constellation collection: " + entry.id);
    }
    ids.add(entry.id);
    return {
      id: entry.id,
      label: entry.label,
      description: entry.description,
      stages: CONSTELLATION_ART.map((stage) => {
        const image = entry.stages.find((asset) => asset.stage === stage.stage);
        if (!image) throw new Error("Missing constellation stage: " + entry.id + "/" + stage.stage);
        return {
          stage: stage.stage, title: stage.title, min: stage.min, max: stage.max,
          width: image.portrait.width, height: image.portrait.height, src: "/" + image.portrait.path,
          homeSrc: "/" + image.home.path, homeWidth: image.home.width, homeHeight: image.home.height,
        };
      }),
    };
  });
}

/** Art approval is not an ownership grant. Keep today's three free collections
 * available without making future catalog entries automatically selectable. */
export const CONSTELLATION_COLLECTIONS = createCollectionRegistry(catalog.collections);
const BASE_COLLECTION_IDS = new Set(releases.free);
export function isBaseCollectionId(id: string): boolean {
  return BASE_COLLECTION_IDS.has(id);
}
export function getBaseCollections(collections: readonly ConstellationCollection[] = CONSTELLATION_COLLECTIONS): ConstellationCollection[] {
  return collections.filter(collection => isBaseCollectionId(collection.id));
}
export const BASE_COLLECTIONS = getBaseCollections();

/** A separate, explicit release list. Artwork approval is NOT release.
 * Keep in sync with the private server catalog. Fourth collection work
 * adds approved artwork and both release gates in a separate reviewed change. */
export const RELEASED_EARNED_COLLECTION_IDS: readonly string[] = Object.freeze([...releases.earned]);
export function isEarnedCollectionId(value: unknown): value is string {
  return typeof value === "string" && /^[a-z][a-z0-9-]{0,63}$/.test(value) && !isBaseCollectionId(value);
}
export function isOwnedCollectionId(id: string, ownedIds: readonly string[] = []): boolean {
  return isBaseCollectionId(id) || (isEarnedCollectionId(id) && ownedIds.includes(id));
}
export function collectionAccess(
  ownedIds: readonly string[],
  collections: readonly ConstellationCollection[] = CONSTELLATION_COLLECTIONS,
  releasedIds: readonly string[] = RELEASED_EARNED_COLLECTION_IDS,
) {
  return {
    owned: collections.filter(item => isOwnedCollectionId(item.id, ownedIds)),
    available: collections.filter(item => isEarnedCollectionId(item.id) &&
      releasedIds.includes(item.id) && !ownedIds.includes(item.id)),
  };
}


export function resolveCollection(saved: string | null, collections: readonly ConstellationCollection[] = BASE_COLLECTIONS): ConstellationCollection {
  const collection = collections.find(({ id }) => id === saved)
    ?? collections.find(({ id }) => id === DEFAULT_COLLECTION_ID);
  if (!collection) throw new Error("Missing default constellation collection");
  return collection;
}

export const DEFAULT_COLLECTION = resolveCollection(null);

export function collectionArt(collection: ConstellationCollection, stage: ConstellationStageNumber): CollectionArtwork {
  const artwork = collection.stages.find((item) => item.stage === stage);
  if (!artwork) throw new RangeError("Unknown constellation stage");
  return artwork;
}
