import announcement from "../public/android-update.json";
import { describe, expect, it } from "vitest";
import {
  readSnooze,
  offerMode,
  retryDelay,
  shouldWelcome,
  updateFeatures,
  updateActionLabel,
  updateOfferKey,
  updateStatusLabel,
  shouldShowUpdateNotice,
  rememberUpdateOffer,
  type UpdateStatus,
} from "../lib/habits/native-app-update";

describe("Play update presentation policy", () => {
  it("uses a distinct offer for each version and install phase", () => {
    expect(updateOfferKey({ status: "available", versionCode: 5 })).toBe("5:available");
    expect(updateOfferKey({ status: "downloaded", versionCode: 5 })).toBe("5:downloaded");
    expect(updateOfferKey({ status: "available", versionCode: 6 })).toBe("6:available");
  });
  it.each(["checking", "unavailable", "unknown", "latest", "downloading"] as UpdateStatus[])(
    "does not offer an update for %s",
    (status) => {
      expect(updateOfferKey({ status, versionCode: 5 })).toBeNull();
    },
  );
  it("dismisses only this version and phase; a new version or completed download can be offered", () => {
    const dismissed = rememberUpdateOffer([], "5:available");
    expect(shouldShowUpdateNotice({ status: "available", versionCode: 5 }, dismissed)).toBe(false);
    expect(shouldShowUpdateNotice({ status: "downloaded", versionCode: 5 }, dismissed)).toBe(true);
    expect(shouldShowUpdateNotice({ status: "available", versionCode: 6 }, dismissed)).toBe(true);
    expect(rememberUpdateOffer(dismissed, "5:available")).toEqual(dismissed);
  });
  it("rejects missing and invalid version codes", () => {
    expect(updateOfferKey({ status: "available" })).toBeNull();
    expect(updateOfferKey({ status: "downloaded", versionCode: -1 })).toBeNull();
  });
  it("never treats a failed or unknown check as current", () => {
    expect(updateStatusLabel({ status: "latest" }, true)).not.toContain("최신");
    expect(updateStatusLabel({ status: "unknown" }, false)).not.toContain("최신");
    expect(updateActionLabel("downloaded")).toBe("다시 시작");
  });
});

describe("major update notices", () => {
  it("only uses exact Play matches and three bounded text rows", () => {
    const code = announcement.versionCode;
    expect(updateFeatures(announcement, code)).toEqual(announcement.features);
    expect(updateFeatures(announcement, code + 1)).toBeUndefined();
    for (const features of [[], [null, null, null], Array(3).fill({ title: "ok", description: "a".repeat(81) })]) {
      expect(updateFeatures({ ...announcement, features }, code)).toBeUndefined();
    }
  });
  it("retries once after 72 hours and shows only a banner on later launches", () => {
    const one = readSnooze({ versionCode: 11, count: 1, at: 100 });
    const two = readSnooze({ versionCode: 11, count: 2, at: 200 });
    expect(offerMode(11, one, 99 + retryDelay, false)).toBe("hidden");
    expect(offerMode(11, one, 100 + retryDelay, false)).toBe("sheet");
    expect(offerMode(11, two, 400, true)).toBe("hidden");
    expect(offerMode(11, two, 400, false)).toBe("banner");
    expect(offerMode(12, two, 400, false)).toBe("sheet");
    expect(readSnooze({ versionCode: 11, count: 1, at: "invalid" })).toBeNull();
  });
  it("does not replay the feature tour on fresh installs, patches or non-Play builds", () => {
    expect(shouldWelcome({ versionCode: 10, upgraded: true }, false)).toBe(true);
    expect(shouldWelcome({ versionCode: 10, upgraded: false }, false)).toBe(false);
    expect(shouldWelcome({ versionCode: 11, upgraded: true }, true)).toBe(false);
    expect(shouldWelcome({ versionCode: 0, upgraded: false }, false)).toBe(false);
  });
});
