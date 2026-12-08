"use client";

import { useEffect, useState } from "react";
import { COLLECTION_PREFERENCE_KEY, CONSTELLATION_COLLECTIONS, DEFAULT_COLLECTION, resolveCollection } from "./collections";

/** No account identifiers, record writes, Outbox, network or migration. */
export function useCollectionPreference() {
  const [collection, setCollection] = useState(DEFAULT_COLLECTION);
  const [loaded, setLoaded] = useState(false);
  const [storageUnavailable, setStorageUnavailable] = useState(false);

  useEffect(() => {
    try {
      setCollection(resolveCollection(localStorage.getItem(COLLECTION_PREFERENCE_KEY)));
    } catch {
      // Optional device display preference must never delay local record access.
    }
    setLoaded(true);
  }, []);

  function chooseCollection(id: string) {
    if (!loaded) return;
    const next = CONSTELLATION_COLLECTIONS.find((entry) => entry.id === id);
    if (!next || next.id === collection.id) return;
    setCollection(next);
    try {
      localStorage.setItem(COLLECTION_PREFERENCE_KEY, next.id);
      setStorageUnavailable(false);
    } catch {
      // The choice is still usable this session, but don't promise persistence.
      setStorageUnavailable(true);
    }
  }

  return { collection, loaded, chooseCollection, storageUnavailable };
}
