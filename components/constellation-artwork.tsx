"use client";

import Image from "next/image";
import { useState } from "react";
import { getConstellationStage, type ConstellationStageNumber } from "@/lib/constellation/art";
import { collectionArt, DEFAULT_COLLECTION, type CollectionArtwork, type ConstellationCollection } from "@/lib/constellation/collections";

/**
 * Artwork-only visual primitive. No record writes, scoring calculation or card copy.
 * Gold frame, stage/score labels, and poetic copy belong to a separate layer.
 * A text alternative remains available if a delivered image fails to load.
 */
export function ConstellationArtwork({
  points,
  stage,
  className = "",
  collection = DEFAULT_COLLECTION,
}: {
  points: number;
  stage?: ConstellationStageNumber;
  className?: string;
  collection?: ConstellationCollection;
}) {
  const art = collectionArt(collection, stage ?? getConstellationStage(points).stage);
  return <ArtworkForStage key={`${collection.id}:${art.stage}`} art={art} collection={collection} className={className} />;
}

function ArtworkForStage({ art, collection, className }: { art: CollectionArtwork; collection: ConstellationCollection; className: string }) {
  const [loadError, setLoadError] = useState(false);
  return (
    <div
      className={`relative mx-auto w-full max-w-[560px] overflow-hidden rounded-2xl bg-[#0b0d26] ${className}`}
      style={{ aspectRatio: `${art.width} / ${art.height}` }}
      data-constellation-stage={art.stage}
      data-constellation-collection={collection.id}
    >
      {loadError ? (
        <div role="img" aria-label={`${art.title} 별자리 아트를 불러올 수 없습니다`} className="flex h-full items-center justify-center px-5 text-center text-sm text-[#f5dfb6]">
          <span>{art.title}</span>
        </div>
      ) : (
        <Image
          src={art.src}
          alt={`${art.title} — ${collection.label} · 별하루 성장 Stage ${art.stage}`}
          fill
          // The packaged APK copies public/assets locally without a Next.js
          // image optimizer server. Only the Android build uses the raw asset.
          unoptimized={process.env.NEXT_PUBLIC_ANDROID_PACKAGED_GUEST === "true"}
          sizes="(max-width: 640px) 92vw, 560px"
          className="object-contain"
          onError={() => setLoadError(true)}
        />
      )}
    </div>
  );
}
