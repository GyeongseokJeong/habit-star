import { useCallback, useEffect, useRef, useState } from "react";
import { App } from "@capacitor/app";
import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import {
  offerMode,
  readSnooze,
  shouldWelcome,
  snoozeKey,
  tourKey,
  tourDuration,
  tourWindow,
  updateFeatures,
  type Installation,
  type Snooze,
  type UpdateFeature,
  updateNoticeKey,
  updateOfferKey,
  shouldShowUpdateNotice,
  rememberUpdateOffer,
  type UpdateInfo,
  type NativeUpdateControls,
} from "../../lib/habits/native-app-update";

interface PlayUpdatePlugin {
  installation(): Promise<Installation>;
  check(): Promise<UpdateInfo>;
  start(options: { versionCode: number }): Promise<{ status: "started" | "canceled"; versionCode: number }>;
  complete(): Promise<void>;
  addListener(
    event: "updateChanged",
    listener: (change: { percent?: number }) => void,
  ): Promise<PluginListenerHandle>;
}

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    // Only a missing key can begin a new tour. Don't reset on corrupt JSON.
    return raw === null ? null : (JSON.parse(raw) ?? undefined);
  } catch {
    return undefined;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Retain session state. */
  }
}

function readDismissed(): string[] {
  const saved = read(updateNoticeKey);
  return Array.isArray(saved) ? saved.filter((key): key is string => typeof key === "string") : [];
}

export function usePlayAppUpdate(android: boolean): NativeUpdateControls | undefined {
  const plugin = useRef<PlayUpdatePlugin | null>(null);
  const [info, setInfo] = useState<UpdateInfo>({ status: "checking" });
  const [busy, setBusy] = useState(false);
  const [failedOffer, setFailedOffer] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(readDismissed);
  const [welcome, setWelcome] = useState(false);
  const [replayUntil, setReplayUntil] = useState(0);
  const welcomeShown = useRef(false);
  const [snooze, setSnooze] = useState(() => readSnooze(read(snoozeKey)));
  const [hidden, setHidden] = useState<number>();
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  const [copy, setCopy] = useState<{ code: number; features?: UpdateFeature[] }>();
  const code = info.status === "available" && updateOfferKey(info) ? info.versionCode : undefined;
  // Record the first actual presentation, even if Android kills the app
  // mid-tour. A deep link may have deferred the welcome until home is idle.
  const markWelcomeShown = useCallback(() => {
    welcomeShown.current = true;
    if (replayUntil) save(tourKey, { startedAt: replayUntil - tourDuration, seen: true });
  }, [replayUntil]);
  const finishWelcome = () => setWelcome(false);
  const working = useRef(false);
  const pending = useRef(false);
  const active = useRef(false);
  const dismiss = useCallback((offer: string | null) => {
    if (!offer) return;
    setDismissed((previous) => {
      const next = rememberUpdateOffer(previous, offer);
      save(updateNoticeKey, next);
      return next;
    });
  }, []);

  const defer = useCallback(
    (versionCode: number) => {
      const next: Snooze = { versionCode, count: snooze?.versionCode === versionCode ? 2 : 1, at: Date.now() };
      setSnooze(next);
      save(snoozeKey, next);
      setHidden(versionCode);
    },
    [snooze],
  );

  // Only a Play offer can trigger this optional, anonymous request. A missing
  // or mismatched announcement retains the standard small update banner.
  useEffect(() => {
    if (!android || !online || !code) return;
    let disposed = false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const url = process.env.NEXT_PUBLIC_SITE_URL + "/android-update.json";
    void fetch(url, {
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((value) => updateFeatures(value, code))
      .catch(() => undefined)
      .then((features) => {
        clearTimeout(timeout);
        if (!disposed) setCopy({ code, features });
      });
    return () => {
      disposed = true;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [android, code, online]);

  const refresh = useCallback(async () => {
    if (!active.current || !plugin.current) return;
    if (working.current) {
      pending.current = true;
      return;
    }
    working.current = true;
    setBusy(true);
    try {
      do {
        pending.current = false;
        const next = await plugin.current.check().catch((): UpdateInfo => ({ status: "unknown" }));
        if (active.current) setInfo(next);
      } while (active.current && pending.current);
    } finally {
      working.current = false;
      if (active.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!android) return;
    active.current = true;
    const bridge = registerPlugin<PlayUpdatePlugin>("ByeolharuAppUpdate");
    plugin.current = bridge;
    let disposed = false;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    let until = 0;
    const checkExpiry = () => {
      if (!until || disposed) return;
      clearTimeout(expiryTimer);
      const remaining = until - Date.now();
      if (remaining > 0 && remaining <= tourDuration) {
        expiryTimer = setTimeout(checkExpiry, remaining);
        return;
      }
      until = 0;
      save(tourKey, true);
      setReplayUntil(0);
      if (!welcomeShown.current) setWelcome(false);
    };
    void bridge
      .installation()
      .then((installation) => {
        if (disposed) return;
        const saved = read(tourKey);
        const windowState = tourWindow(
          installation,
          saved,
          Date.now(),
          process.env.NEXT_PUBLIC_ANDROID_TEST_BUILD === "true",
        );
        if (windowState === null) return;
        if (windowState === true) {
          if (saved !== true) save(tourKey, true);
          return;
        }
        if (saved === null) save(tourKey, windowState);
        until = windowState.startedAt + tourDuration;
        setReplayUntil(until);
        setWelcome(shouldWelcome(installation, windowState.seen));
        checkExpiry();
      })
      .catch(() => {});
    const onUpdate = ({ percent }: { percent?: number } = {}) => {
      if (disposed) return;
      if (percent === undefined) void refresh();
      else setInfo((current) => (current.status === "downloading" ? { ...current, percent } : current));
    };
    const updateListener = bridge.addListener("updateChanged", onUpdate).catch(() => null);
    const resume = () => {
      checkExpiry();
      setOnline(navigator.onLine !== false);
      setHidden(undefined);
      void refresh();
    };
    const offline = () => setOnline(false);
    document.addEventListener("visibilitychange", checkExpiry);
    window.addEventListener("online", resume);
    window.addEventListener("offline", offline);
    const appListener = App.addListener("appStateChange", ({ isActive }) => {
      if (isActive) resume();
    }).catch(() => null);
    void refresh();
    return () => {
      disposed = true;
      clearTimeout(expiryTimer);
      document.removeEventListener("visibilitychange", checkExpiry);
      window.removeEventListener("online", resume);
      window.removeEventListener("offline", offline);
      active.current = false;
      void updateListener.then((handle) => handle?.remove()).catch(() => {});
      void appListener.then((handle) => handle?.remove()).catch(() => {});
    };
  }, [android, refresh]);

  const offer = updateOfferKey(info);
  const major = code !== undefined && copy?.code === code ? copy.features : undefined;
  const error = offer !== null && failedOffer === offer;
  const mode = code ? offerMode(code, snooze, Date.now(), hidden === code) : null;
  const act = useCallback(async () => {
    if (!plugin.current || working.current) return;
    setFailedOffer(null);
    if (info.status !== "available" && info.status !== "downloaded") {
      setBusy(true);
      try {
        await refresh();
      } finally {
        setBusy(false);
      }
      return;
    }
    working.current = true;
    setBusy(true);
    try {
      if (info.status === "available") {
        if (!code || navigator.onLine === false) throw Error("No online offer");
        const result = await plugin.current.start({ versionCode: code });
        if (major && result.versionCode === code) {
          if (result.status === "canceled") defer(result.versionCode);
          else setHidden(result.versionCode);
        } else dismiss(updateOfferKey({ status: "available", versionCode: result.versionCode }) ?? offer);
      } else {
        await plugin.current.complete();
      }
    } catch {
      setFailedOffer(offer);
    } finally {
      working.current = false;
      await refresh();
      setBusy(false);
    }
  }, [info.status, offer, dismiss, refresh, major, code, defer]);

  if (!android) return undefined;
  const available =
    !!code &&
    copy?.code === code &&
    online &&
    mode !== "hidden" &&
    hidden !== code &&
    shouldShowUpdateNotice(info, dismissed);
  const ready = info.status === "downloaded" && shouldShowUpdateNotice(info, dismissed);
  return {
    info,
    busy,
    error,
    welcome,
    markWelcomeShown,
    finishWelcome,
    replayUntil,
    notice: welcome || available || ready || info.status === "downloading",
    features: mode === "sheet" && !error ? major : undefined,
    dismiss: () => (major && code ? defer(code) : dismiss(offer)),
    act: () => void act(),
  };
}
