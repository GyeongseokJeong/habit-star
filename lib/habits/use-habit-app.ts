"use client";
import {boundaryFor,syncReports,type SealBatch,type ReportPage} from "./sealed-recap";
import type { WeeklyCommand } from "./weekly";
import { recordDayKey } from "./record-day.js";
import { failurePhase, syncStatus } from "./sync-status";
import type { LoadingPhase, SyncProgressPhase } from "./starlight-loading";
import type { RecordErrorSource } from "./record-storage-view";
import { captureLegacy } from "./migration";
import { parseRestorableState } from "./restore-backup";
import { SYNC_CONNECTION_WAITING } from "./sync-notice-policy";
import { blockWidgetPractice, widgetPracticeBlocked, WIDGET_PRACTICE_BLOCK_KEY, type WidgetPracticeCommand, type WidgetPracticeResult } from "./widget-practice";
import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { cloudEnabled, supabase } from "../supabase/client";
import { clearDeletedMemberLocalData } from "./member-deletion-cache";
import { requestAccountDeletion } from "../supabase/delete-account";
import { canUseOfflineVerifiedSession } from "../supabase/offline-auth";
import { readAndroidLocalIdentity, VERIFIED_USER_KEY } from "../supabase/android-local-identity";
import { entityKey, type Habit, type Conflict } from "./domain";
import {
  LocalRepository,
  GuestRepository,
  MemberRepository,
  type Snapshot,
} from "./repository";
import { SyncEngine, SupabaseTransport, importGuest, ImportWorkflowError, nextSendableOperation } from "./sync";
import { collectionAccess } from "../constellation/collections";
import type { CollectionClaimResult } from "../constellation/collection-choice-policy";
import { AndroidSyncCoordinator, type SyncAttempt } from "./android-sync-coordinator";
export function downloadBackup(content: string, prefix = "byeolharu-backup") {
  const url = URL.createObjectURL(
    new Blob([content], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `${prefix}-${Date.now()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const androidPackaged = process.env.NEXT_PUBLIC_ANDROID_PACKAGED_GUEST === "true";

export function useHabitApp(samples: () => Habit[], nativeBackupExport?: (content: string) => Promise<void>) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [user, setUser] = useState<User | null>(null),
    [problem, setProblem] = useState<{ message: string; source?: RecordErrorSource }>({ message: "" }),
    [statusMessage, setStatus] = useState("준비 중"),
    [busy, setBusy] = useState(false);
  const { message: error, source: errorSource } = problem;
  const setError = useCallback((message: string, source?: RecordErrorSource) => {
    setProblem(previous => previous.message === message && previous.source === source ? previous : { message, source });
  }, []);
  const [syncProgress, setSyncProgress] = useState<{ engine: SyncEngine; phase: SyncProgressPhase } | null>(null);
  const [startupPhase, setStartupPhase] = useState<LoadingPhase>("opening-device");
  const [online, setOnline] = useState(true);
  const [deletionNotice, setDeletionNotice] = useState("");
  const [logoutNotice, setLogoutNotice] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const deletionInFlight = useRef(false);
  const deletedIdentity = useRef<string | null>(null);
  const switchIdentity = useRef<((u: User | null) => Promise<void>) | null>(null);
  const repo = useRef<LocalRepository | null>(null),
    engine = useRef<SyncEngine | null>(null),
    cloud = useRef<SupabaseTransport | null>(null),
    epoch = useRef(0),
    running = useRef<{ engine: SyncEngine; promise: Promise<SyncAttempt> } | null>(
      null,
    );
  const coordinator = useRef<AndroidSyncCoordinator | null>(null);
  const nativeForeground = useRef(true);
  const observedRevision = useRef<{ repo: LocalRepository; revision: number } | null>(null);
  const renderedDay = useRef<{ repo: LocalRepository; day: string; timezone: string } | null>(null);
  const foreground = () => nativeForeground.current && document.visibilityState !== "hidden";
  const currentLocalMember = (r: LocalRepository, token: number) => {
    if (repo.current !== r || epoch.current !== token) return false;
    if (!androidPackaged) return true;
    const local = readAndroidLocalIdentity(localStorage);
    return local.kind === "member" && r.scope === "member:" + local.user.id;
  };
  const refresh = useCallback(async (r = repo.current) => {
    if (!r) return;
    const s = await r.load();
    if (repo.current === r) {
      setSnapshot(s);
      if (androidPackaged) renderedDay.current = s.state.entities[entityKey("days",s.day,s.day)]
        ? {repo:r,day:s.day,timezone:s.state.timezone} : null;
      if (androidPackaged && r.member) {
        const revision = s.state.localRevision ?? 0;
        const previous = observedRevision.current;
        // The subscription observes both local UI and warm/cold widget writes.
        // Sync metadata/pull transactions do not advance localRevision.
        if ((!previous || previous.repo !== r || previous.revision !== revision) &&
            nextSendableOperation(s.state)) coordinator.current?.changed();
        observedRevision.current = {repo:r,revision};
      }
      return s;
    }
  }, []);
  const activeIdentity = useRef<string | null | undefined>(undefined);
  const widgetIdentityReady = useRef(false);
  const widgetLogoutPending = useRef(false);
  const failures = useRef(0),
    retryAt = useRef(0);
  const runSync = useCallback(
    async (force = true): Promise<SyncAttempt> => {
      if (deletionInFlight.current || (androidPackaged &&
          (navigator.onLine === false || !foreground())) ||
          (!androidPackaged && !force && Date.now() < retryAt.current))
        return {status:"skipped"};
      const current = repo.current,
        activeEngine = engine.current,
        token = epoch.current;
      if (!current || !activeEngine || (androidPackaged && !currentLocalMember(current, token)))
        return {status:"skipped"};
      if (running.current?.engine === activeEngine)
        return running.current.promise;
      const active = () => repo.current === current && engine.current === activeEngine &&
        (!androidPackaged || currentLocalMember(current, token));
      const reportProgress = (phase: SyncProgressPhase) => {
        if (active()) setSyncProgress(previous =>
          previous?.engine === activeEngine && previous.phase === phase ? previous : { engine: activeEngine, phase });
      };
      const task = async (): Promise<SyncAttempt> => {
        try {
          const result = await activeEngine.run(reportProgress);
          if (!active()) return {status:"skipped"};
          if (result?.status !== "completed") {
            await refresh(current);
            return {status:"skipped"};
          }
          failures.current = 0;
          retryAt.current = 0;
          setError("");
          // Initial pull can hydrate a member that had no local day yet.
          reportProgress("preparing-today");
          await current.ensureDay(active);
          const fresh = await refresh(current);
          if (!active() || !fresh) return {status:"skipped"};
          return {status:"completed",pending:!!nextSendableOperation(fresh.state)};
        } catch (e) {
          const message = e instanceof Error ? e.message : "동기화 실패";
          if (active()) {
            if (!androidPackaged) {
              failures.current++;
              retryAt.current = /auth_required|invalid_|operation_id_reused/.test(message)
                ? Infinity : Date.now() + Math.min(300000, 1000 * 2 ** Math.min(failures.current, 9)) *
                    (0.8 + Math.random() * 0.4);
            }
            // Normal offline/background deferral is not a failed local save.
            // The persisted sync status remains waiting; explicit retries
            // receive feedback using the existing status surface.
            if (!androidPackaged || force || failurePhase(e) !== "waiting")
              setError(message === "auth_required"
                ? "인증이 만료되었습니다. 다시 로그인해주세요. 미전송 기록은 보존됩니다."
                : androidPackaged && failurePhase(e) === "waiting"
                  ? SYNC_CONNECTION_WAITING
                  : "동기화하지 못했습니다. 로컬 기록은 보존됩니다. 연결을 확인하고 다시 시도해주세요.");
            // A first pull may have committed before a later transport failure.
            // Materialize today only from that verified hydrated local cache.
            // The failure (including final-pull obligation) remains unchanged.
            if (failurePhase(e) !== "auth_required") {
              const local = await current.state().catch(() => null);
              if (active() && local?.hydrated) {
                reportProgress("preparing-today");
                await current.ensureDay(active).catch(() => {});
              }
            }
            await refresh(current).catch(() => {});
          }
          return {status:"failed",error:message};
        }
      };
      reportProgress("syncing");
      const promise = task();
      running.current = { engine: activeEngine, promise };
      try {
        return await promise;
      } finally {
        if (running.current?.promise === promise) {
          running.current = null;
          setSyncProgress(previous => previous?.engine === activeEngine ? null : previous);
        }
      }
    },
    [refresh],
  );
  const sync = useCallback(async (force = true): Promise<void> => {
    if (!androidPackaged) { await runSync(force); return; }
    if (force) await coordinator.current?.manual();
    // Automatic changes are driven by committed localRevision in refresh(),
    // not UI click frequency or storage metadata writes.
  }, [runSync]);
  useEffect(() => {
    setOnline(navigator.onLine !== false);
    let disposed = false,
      verification = 0,
      unsubscribe: undefined | (() => void);
    const detach = () => {
      activeIdentity.current = undefined;
      ++epoch.current;
      widgetIdentityReady.current = false;
      coordinator.current?.stop();
      coordinator.current = null;
      observedRevision.current = null;
      renderedDay.current = null;
      engine.current?.stop();
      engine.current = null;
      cloud.current = null;
      failures.current = 0;
      retryAt.current = 0;
      unsubscribe?.();
      unsubscribe = undefined;
      repo.current?.close();
      repo.current = null;
      setSnapshot(null);
      setSyncProgress(null);
      setStartupPhase("opening-device");
      setBusy(false);
      setUser(null);
      setError("");
      setStatus("준비 중");
    };
    // A local member can only reopen an existing, hydrated scope. Initial
    // login and account switches still need online identity verification.
    const switchTo = async (u: User | null, localOnly = false, stillCurrent = () => true) => {
      if (disposed || !stillCurrent()) return;
      if (u?.id === deletedIdentity.current) u = null;
      const identity = u?.id ?? null;
      if (androidPackaged && cloudEnabled() && identity === null &&
          readAndroidLocalIdentity(localStorage).kind !== "guest") {
        detach();
        setStatus("로그인 확인 필요");
        return;
      }
      if (activeIdentity.current === identity && repo.current) {
        if (!localOnly) {
          if (u) setUser(u);
          if (!androidPackaged) {
            retryAt.current = 0;
            void sync();
          }
        }
        return;
      }
      detach();
      activeIdentity.current = identity;
      const token = epoch.current;
      let opening: LocalRepository | undefined;
      const active = () => !disposed && epoch.current === token && stillCurrent();
      try {
        const r = opening = u ? (localOnly ? new MemberRepository(u.id, true) : new MemberRepository(u.id)) : new GuestRepository(samples);
        if (u && localOnly) {
          if (!(await r.state()).hydrated) throw Error("member_not_hydrated");
        } else await r.initialize();
        if (!active()) { r.close(); return; }
        // Materialize today before any network work, including a cached
        // member opening on a new date. An unhydrated member cannot seed it.
        await r.ensureDay(active);
        if (!active()) { r.close(); return; }
        if (u) {
          const memberId = u.id;
          const memberActive = () => !disposed && currentLocalMember(r, token);
          const requestGuard = () => {
            if (!memberActive()) throw Error("account_changed");
            if (navigator.onLine === false) throw Error("network_unavailable");
            if (!foreground() || deletionInFlight.current) throw Error("sync_deferred");
          };
          const transport = new SupabaseTransport(supabase(), memberId, androidPackaged ? () => {
            // A definitive rejection during sync must also revoke local access.
            // Never revoke the new account from a stale in-flight request.
            if (disposed || epoch.current !== token || repo.current !== r ||
                widgetLogoutPending.current || deletionInFlight.current) return;
            ++verification;
            try {
              if (localStorage.getItem(VERIFIED_USER_KEY) === memberId)
                localStorage.removeItem(VERIFIED_USER_KEY);
            } catch {}
            detach();
            setStatus("로그인 확인 필요");
            setError("인증을 다시 확인해주세요. 기기의 기존 기록은 보존됩니다.");
          } : undefined, androidPackaged ? requestGuard : undefined);
          cloud.current = transport;
          engine.current = new SyncEngine(r, transport, androidPackaged ?
            {singlePullWhenIdle:true,active:memberActive} : {});
          if (androidPackaged) coordinator.current = new AndroidSyncCoordinator({
            run: runSync,
            online: () => navigator.onLine !== false,
            foreground: () => foreground() && !deletionInFlight.current,
            active: memberActive,
            offlineManual: () => {
              if (memberActive()) setError(SYNC_CONNECTION_WAITING);
            },
          });
        }
        repo.current = r;
        setUser(u);
        if (u) { setDeletionNotice(""); setLogoutNotice(""); }
        unsubscribe = r.subscribe(() => {
          void refresh(r).catch(() => {
            if (repo.current === r) {
              coordinator.current?.stop();
              engine.current?.stop();
              setSnapshot(null);
              setStatus("로그인 필요");
            }
          });
        });
        await refresh(r);
        if (!active() || repo.current !== r) return;
        if (androidPackaged && u) {
          coordinator.current?.start();
        } else if (!localOnly && u) {
          await sync(false);
          if (!active() || repo.current !== r) return;
          // If first hydration seeded a day, deliver that pending operation.
          if ((await r.state()).outbox.length) void sync(false);
        }
      } catch (e) {
        if (opening && repo.current !== opening) opening.close();
        if (active()) {
          if (u && localOnly && !repo.current) {
            // Do not initialize an empty member store or silently use guest.
            activeIdentity.current = undefined;
            setStatus("로그인 확인 필요");
          } else {
            setError(e instanceof Error ? e.message : "저장소를 열지 못했어요.");
            setStatus("저장 확인 필요");
          }
        }
      }
    };
    switchIdentity.current = switchTo;
    let subscription: { unsubscribe: () => void } | undefined;
    let refreshAndroidIdentity: (() => Promise<void>) | undefined;
    if (cloudEnabled()) {
      const cached = () => readAndroidLocalIdentity(localStorage);
      const localMatches = (identity: string | null) => {
        const local = cached();
        return local.kind === "guest" ? identity === null :
          local.kind === "member" && local.user.id === identity;
      };
      const openLocal = async (id: number) => {
        const local = cached();
        if (local.kind === "unverified") {
          if (!disposed && id === verification) {
            detach();
            setStatus("로그인 확인 필요");
          }
          return;
        }
        const user = local.kind === "member" ? local.user : null;
        const active = () => !disposed && id === verification && localMatches(user?.id ?? null);
        await switchTo(user, true, active);
        if (active() && activeIdentity.current === (user?.id ?? null) && repo.current)
          widgetIdentityReady.current = true;
      };
      const verified = async () => {
        const { data: { user }, error } = await supabase().auth.getUser();
        if (user?.email_confirmed_at) return { user, transient: false, clearMarker: false };
        if (canUseOfflineVerifiedSession(error)) {
          if (androidPackaged) return { user: null, transient: true, clearMarker: false };
          const { data: { session } } = await supabase().auth.getSession();
          try {
            if (session?.user.email_confirmed_at &&
              session.user.id === localStorage.getItem(VERIFIED_USER_KEY))
              return { user: session.user, transient: true, clearMarker: false };
          } catch {}
          return { user: null, transient: true, clearMarker: false };
        }
        return { user: null, transient: false, clearMarker: true };
      };
      const refreshIdentity = async () => {
        if (!androidPackaged) widgetIdentityReady.current = false;
        const id = ++verification;
        if (androidPackaged && navigator.onLine === false) {
          await openLocal(id);
          return;
        }
        if (!repo.current) {
          setStartupPhase("checking-account");
          setStatus("준비 중");
        }
        const result = await verified().catch(error => ({
          user: null,
          transient: androidPackaged && canUseOfflineVerifiedSession(error),
          clearMarker: androidPackaged && !canUseOfflineVerifiedSession(error),
        }));
        if (disposed || id !== verification) return;
        if (androidPackaged && result.transient) {
          await openLocal(id);
          return;
        }
        const { user: u, clearMarker } = result;
        // Never promote an SDK cache to server authority. Explicit rejection
        // invalidates local access but leaves the member scope and Outbox intact.
        try {
          if (u && u.id !== deletedIdentity.current) localStorage.setItem(VERIFIED_USER_KEY, u.id);
          else if (clearMarker) localStorage.removeItem(VERIFIED_USER_KEY);
        } catch {}
        if (androidPackaged && !localMatches(u?.id ?? null)) {
          detach();
          setStatus("로그인 확인 필요");
          return;
        }
        await switchTo(u, false, () => id === verification && (!androidPackaged || localMatches(u?.id ?? null)));
        if (!disposed && id === verification && activeIdentity.current === (u?.id ?? null) && repo.current)
          widgetIdentityReady.current = !androidPackaged || localMatches(u?.id ?? null);
        // A previous process may have died during logout/deletion. Only a
        // fresh non-transient verification may retire that abandoned fence.
        if (androidPackaged && !disposed && id === verification &&
            widgetIdentityReady.current && !widgetLogoutPending.current && !deletionInFlight.current) {
          try { localStorage.removeItem(WIDGET_PRACTICE_BLOCK_KEY); } catch {}
        }
      };
      let booting = androidPackaged;
      if (androidPackaged) {
        refreshAndroidIdentity = refreshIdentity;
        const id = ++verification;
        void openLocal(id).then(() => {
          booting = false;
          if (!disposed && id === verification) {
            if (navigator.onLine !== false && (!repo.current?.member || widgetPracticeBlocked(localStorage))) void refreshIdentity();
            else if (!repo.current) setStatus("로그인 확인 필요");
          }
        });
      } else void refreshIdentity();
      subscription = supabase().auth.onAuthStateChange((event, session) => {
        if (["SIGNED_IN", "SIGNED_OUT", "USER_UPDATED", "TOKEN_REFRESHED"].includes(event)) {
          if (androidPackaged) {
            const incoming = session?.user.id ?? null;
            // Invalidate stale verification results synchronously. Same-account
            // refreshes do not revoke already-established local access.
            const changed = event === "SIGNED_OUT" ||
              (activeIdentity.current !== undefined && activeIdentity.current !== incoming) ||
              (incoming !== null && !localMatches(incoming));
            if (changed) {
              ++verification;
              try { localStorage.removeItem(VERIFIED_USER_KEY); } catch {}
              detach();
            } else if (booting) return;
            else if (incoming !== null && repo.current?.member &&
                activeIdentity.current === incoming && localMatches(incoming) &&
                (event === "TOKEN_REFRESHED" || event === "SIGNED_IN")) return;
            else ++verification;
          } else widgetIdentityReady.current = false;
          setTimeout(() => {
            if (!disposed) void refreshIdentity();
          }, 0);
        }
      }).data.subscription;
    } else void switchTo(null).then(() => {
      if (!disposed && repo.current && activeIdentity.current === null) widgetIdentityReady.current = true;
    });

    const tick = async (forceLocalRefresh = false) => {
      const r = repo.current;
      if (!r || (androidPackaged && !foreground())) return;
      try {
        const rendered = renderedDay.current;
        const sameDay = androidPackaged && rendered?.repo === r &&
          rendered.day === recordDayKey(new Date(), r.member ? rendered.timezone : undefined);
        // A same-day idle tick needs neither an IndexedDB write nor a full
        // history projection. Foreground/reconnect still reload committed data.
        if (sameDay && !forceLocalRefresh) return;
        if (!sameDay) await r.ensureDay(() => repo.current === r && !disposed &&
          (!androidPackaged || !r.member || currentLocalMember(r, epoch.current)));
        await refresh(r);
        // Android remote timing is completely separate from local date ticks.
        if (!androidPackaged) await sync(false);
      } catch {}
    };
    const timer = setInterval(() => {
      void tick();
    }, 30000);
    const hasActiveMember = () => !!repo.current?.member &&
      currentLocalMember(repo.current, epoch.current) && !!coordinator.current;
    const online = () => {
      setOnline(true);
      if (androidPackaged) {
        coordinator.current?.connectivityChanged();
        if ((!hasActiveMember() || widgetPracticeBlocked(localStorage)) && refreshAndroidIdentity && foreground())
          void refreshAndroidIdentity();
      } else retryAt.current = 0;
      void tick(true);
    };
    const offline = () => { setOnline(false); coordinator.current?.connectivityChanged(); };
    // Native and browser foreground events can arrive together. Use elapsed
    // time rather than wall time; clock/timezone changes must not starve sync.
    let lastForegroundTick = -Infinity;
    const foregroundTick = () => {
      if (androidPackaged) {
        coordinator.current?.foregroundChanged();
        if (!foreground()) return;
      }
      const now = androidPackaged ? performance.now() : Date.now();
      if (now - lastForegroundTick < 800) return;
      lastForegroundTick = now;
      if (refreshAndroidIdentity && navigator.onLine !== false && (!hasActiveMember() || widgetPracticeBlocked(localStorage)))
        void refreshAndroidIdentity();
      void tick(true);
    };
    // This debounced refresh signal is also emitted by document visibility.
    // Only explicit native activity events may open the native gate.
    const nativeResume = () => {
      foregroundTick();
    };
    // The native event itself must re-evaluate the schedule and local day:
    // the paired visibility/resume event may have fired too early or been
    // suppressed by the bridge's 800ms debounce.
    const nativeActive = () => {
      nativeForeground.current = true;
      foregroundTick();
    };
    const nativePause = () => {
      nativeForeground.current = false;
      coordinator.current?.foregroundChanged();
    };
    const visibleOnce = () => {
      if (document.visibilityState === "visible") foregroundTick();
      else if (androidPackaged) coordinator.current?.foregroundChanged();
    };
    // A living Android WebView owns the local day; the system maintenance
    // receiver cannot open a competing detached runtime. This signal performs
    // only a local transaction; any new Outbox revision follows normal
    // foreground batch scheduling, never a special background cloud request.
    const localDayRefresh = () => {
      const r = repo.current;
      if (!r) return;
      void r.ensureDay(() => repo.current === r).then(() => refresh(r)).catch(() => {});
    };
    window.addEventListener("byeolharu:local-day-refresh", localDayRefresh);
    window.addEventListener("byeolharu:native-resume", nativeResume);
    window.addEventListener("byeolharu:native-pause", nativePause);
    window.addEventListener("byeolharu:native-active", nativeActive);
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", visibleOnce);
    return () => {
      disposed = true;
      switchIdentity.current = null;
      widgetIdentityReady.current = false;
      ++epoch.current;
      clearInterval(timer);
      window.removeEventListener("byeolharu:local-day-refresh", localDayRefresh);
      window.removeEventListener("byeolharu:native-resume", nativeResume);
      window.removeEventListener("byeolharu:native-pause", nativePause);
      window.removeEventListener("byeolharu:native-active", nativeActive);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", visibleOnce);
      unsubscribe?.();
      subscription?.unsubscribe();
      coordinator.current?.stop();
      coordinator.current = null;
      observedRevision.current = null;
      renderedDay.current = null;
      engine.current?.stop();
      engine.current = null;
      cloud.current = null;
      repo.current?.close();
      repo.current = null;
      activeIdentity.current = undefined;
    };
  }, [samples, refresh, sync, runSync]);
  const setHabits = useCallback(
    async (update: Habit[] | ((h: Habit[]) => Habit[])) => {
      const r = repo.current, token = epoch.current;
      if (!r || !snapshot) throw Error("저장소 준비를 기다려주세요.");
      const allowed = () => {
        if (repo.current !== r || epoch.current !== token || deletionInFlight.current || widgetLogoutPending.current) return false;
        if (!androidPackaged || !cloudEnabled()) return true;
        const local = readAndroidLocalIdentity(localStorage);
        return local.kind === "member" ? r.scope === "member:" + local.user.id :
          local.kind === "guest" && r.scope === "guest";
      };
      try {
        if (!allowed()) throw Error("account_changed");
        await r.ensureDay();
        await r.changeHabits((h) =>
          typeof update === "function" ? update(h) : update,
          allowed, snapshot.day,
        );
        await refresh(r);
        // Guest writes have no cloud sync to clear a previous storage error.
        // Hide a stale failure only after the local transaction has succeeded.
        if (!user) setError("");
        if (!androidPackaged) void sync(false);
      } catch (e) {
        if (repo.current !== r || epoch.current !== token) throw e;
        if (e instanceof Error && e.message === "day_changed" && allowed()) {
          await r.ensureDay(allowed);
          await refresh(r);
        }
        const reason = e instanceof Error ? e.message : "";
        if (reason === "day_changed") {
          setError("기록 날짜가 바뀌었어요. 오늘의 습관을 다시 열어주세요.");
        } else if (reason === "account_changed") {
          setError("계정이 변경되어 기록을 저장하지 못했어요.");
        } else if (reason === "conflict") {
          setError("계정 메뉴에서 충돌을 먼저 해결해주세요.");
        } else {
          setError("저장하지 못했습니다. 백업을 내려받고 저장 공간을 확인해주세요.", r.member ? undefined : "storage");
        }
        throw e;
      }
    },
    [snapshot, refresh, sync, user],
  );
  // Android experimental warm-runtime entry only. Never open a scope from
  // the command; reuse the verified repository already owned by this hook.
  const applyWidgetPractice = useCallback(async (command: WidgetPracticeCommand, deadline: number,
    onCommitted?: (snapshot: Snapshot, memberUserId: string | null) => void): Promise<WidgetPracticeResult> => {
    const r = repo.current, token = epoch.current;
    const local = androidPackaged && cloudEnabled() ? readAndroidLocalIdentity(localStorage) : null;
    const localScope = local?.kind === "member" ? "member:" + local.user.id : local?.kind === "guest" ? "guest" : null;
    const allowed = () => Boolean(r && repo.current === r && epoch.current === token &&
      (!local || (local.kind !== "unverified" && localScope === r.scope && local.unchanged())) &&
      widgetIdentityReady.current && !widgetLogoutPending.current && !deletionInFlight.current &&
      (!androidPackaged || !widgetPracticeBlocked(localStorage)) &&
      r.scope === command.scope && Date.now() < deadline);
    if (deletionInFlight.current || !r || !allowed()) return "not-ready";
    if (cloudEnabled() && !androidPackaged) {
      try {
        const {data:{session},error} = await supabase().auth.getSession();
        if (error || (session?.user.id ?? null) !== activeIdentity.current ||
            (r.member && localStorage.getItem("byeolharu_verified_user") !== session?.user.id))
          return "not-ready";
      } catch { return "not-ready"; }
    }
    if (!allowed()) return "not-ready";
    const result = await r.applyWidgetPractice(command, allowed);
    if ((result === "saved" || result === "stale") && repo.current === r && epoch.current === token) {
      // A failed projection refresh is not proof the local commit failed.
      const committed = await refresh(r).catch(() => undefined);
      // Do not wait for a hidden React tree to render or flush effects before
      // publishing the committed state to the launcher.
      if (committed && allowed()) {
        try { onCommitted?.(committed, r.member ? r.scope.slice("member:".length) : null); } catch {}
      }
      if (result === "saved" && !androidPackaged) void sync(false);
    }
    return result;
  }, [refresh, sync]);
  const ensureDay = useCallback(async () => {
    const r = repo.current;
    if (r) {
      await r.ensureDay();
      await refresh(r);
    }
  }, [refresh]);
  const backupEpoch = epoch.current;
  const isBackupScopeCurrent = (target: LocalRepository, token: number) => {
    const expected = user?.id ?? null;
    if (!snapshot || repo.current !== target || epoch.current !== token ||
        token !== backupEpoch || activeIdentity.current !== expected ||
        target.scope !== (expected ? "member:" + expected : "guest")) return false;
    if (!cloudEnabled()) return true;
    if (!androidPackaged) {
      // A web auth event invalidates identity readiness even before the
      // asynchronous verification/scope switch has finished.
      if (!widgetIdentityReady.current) return false;
      try { return !expected || localStorage.getItem(VERIFIED_USER_KEY) === expected; }
      catch { return false; }
    }
    const local = readAndroidLocalIdentity(localStorage);
    return local.kind === "member" ? target.scope === "member:" + local.user.id :
      local.kind === "guest" && target.scope === "guest";
  };
  const saveWeekly = async (command: WeeklyCommand) => {
    const target = repo.current, token = epoch.current;
    if (!target || !snapshot || !isBackupScopeCurrent(target, token)) throw Error("account_changed");
    const allowed = () => !deletionInFlight.current && !widgetLogoutPending.current && isBackupScopeCurrent(target, token);
    await target.weekly(command, snapshot.day, allowed);
    if (!allowed()) throw Error("account_changed");
    const saved = await refresh(target);
    if (!androidPackaged) void sync(false);
    return saved;
  };
  const correctDaily = async (base: import("./domain").Entity, patch: import("./domain").DailyRecordPatch) => {
    const target = repo.current, token = epoch.current;
    if (!target || !snapshot || !isBackupScopeCurrent(target, token)) throw Error("account_changed");
    const allowed = () => !deletionInFlight.current && !widgetLogoutPending.current && isBackupScopeCurrent(target, token);
    await target.correctDaily(base, patch, snapshot.day, allowed);
    if (!allowed()) throw Error("account_changed");
    await refresh(target);
    // A guest can retry a failed home write in detail. Keep any newer warning.
    if (!target.member && allowed() && problem.source === "storage") {
      setProblem(current => current === problem ? { message: "" } : current);
    }
    if (!androidPackaged) void sync(false);
  };
  const chooseCollection = async (id: string) => {
    const target = repo.current, token = epoch.current;
    if (!target || !snapshot || !isBackupScopeCurrent(target, token)) throw Error("account_changed");
    const allowed = () => !deletionInFlight.current && !widgetLogoutPending.current && isBackupScopeCurrent(target, token);
    await target.ensureDay(allowed);
    await target.chooseCollection(id, allowed, snapshot.day);
    if (!allowed()) throw Error("account_changed");
    await refresh(target);
    if (!androidPackaged) void sync(false);
  };
  const claimCollection = async (id: string): Promise<CollectionClaimResult["status"]> => {
    const target = repo.current, token = epoch.current, transport = cloud.current;
    if (!target || !snapshot || !isBackupScopeCurrent(target, token)) throw Error("account_changed");
    const allowed = () => !deletionInFlight.current && !widgetLogoutPending.current && isBackupScopeCurrent(target, token);
    const latest = await target.state();
    if (!allowed()) throw Error("account_changed");
    if (!collectionAccess(latest.collectionOwnedIds ?? []).available.some(item => item.id === id)) {
      if (latest.collectionOwnedIds?.includes(id)) return "already-owned";
      return "not-released";
    }
    await target.ensureDay(allowed);
    if (!target.member) {
      const result = await target.claimGuestCollection(id, allowed, snapshot.day);
      if (!allowed()) throw Error("account_changed");
      await refresh(target);
      return result;
    }
    if (!transport || navigator.onLine === false) throw Error("network_unavailable");
    if (latest.collectionOwnedIds === undefined) throw Error("collection_sync_required");
    // Send persisted earned milestones first; the server serializes all
    // account claims even when separate clients are using different devices.
    await target.observeCollectionMilestone(allowed, snapshot.day);
    const syncResult = await runSync(true);
    if (!allowed()) throw Error("account_changed");
    if (syncResult.status !== "completed" || syncResult.pending)
      throw Error("collection_sync_required");
    const result = await transport.rpc<{status: CollectionClaimResult["status"]; ownedIds: string[]}>("claim_collection", { p_id: id });
    if (!allowed()) throw Error("account_changed");
    if (!["claimed", "already-owned", "not-released", "no-choice"].includes(result.status) ||
        ((result.status === "claimed" || result.status === "already-owned") && !result.ownedIds.includes(id)))
      throw Error("invalid_collection_ownership");
    await target.acceptMemberCollectionOwnership(result.ownedIds, allowed);
    if (!allowed()) throw Error("account_changed");
    await refresh(target);
    return result.status;
  };
  const observeCollectionMilestone = async () => {
    const target = repo.current, token = epoch.current;
    if (!target || !snapshot || !isBackupScopeCurrent(target, token)) return;
    const allowed = () => !deletionInFlight.current && !widgetLogoutPending.current && isBackupScopeCurrent(target, token);
    await target.ensureDay(allowed);
    await target.observeCollectionMilestone(allowed, snapshot.day);
    if (allowed()) {
      await refresh(target);
      if (!androidPackaged) void sync(false);
    }
  };
  const backup = async () => {
    const target = repo.current, token = epoch.current;
    if (!target || !isBackupScopeCurrent(target, token)) throw Error("기록이 준비된 뒤 백업해주세요.");
    const content = await target.exportBackup();
    if (!isBackupScopeCurrent(target, token)) throw Error("계정이 변경되어 백업을 중단했습니다.");
    if (nativeBackupExport) await nativeBackupExport(content);
    else downloadBackup(content);
  };
  // A failed web guest initialization can still rescue the four allowlisted
  // legacy keys. Never read IndexedDB or SDK/session keys in this path.
  const canRecoverLegacy = () => !androidPackaged && !nativeBackupExport &&
    !snapshot && statusMessage === "저장 확인 필요" && !repo.current &&
    activeIdentity.current === null && epoch.current === backupEpoch;
  const legacyBackupAvailable = canRecoverLegacy();
  const backupLegacy = () => {
    if (!canRecoverLegacy()) throw Error("이전 기록 원문을 백업할 수 없는 상태예요.");
    const content = JSON.stringify(captureLegacy(localStorage), null, 2);
    if (!canRecoverLegacy()) throw Error("계정이 변경되어 백업을 중단했습니다.");
    downloadBackup(content, "byeolharu-legacy-original");
  };
  const previewImport = async () => {
    const guest = new GuestRepository(samples);
    try {
      await guest.initialize();
      return await guest.load();
    } finally {
      guest.close();
    }
  };
  const migrate = async () => {
    const target = repo.current,
      transport = cloud.current,
      token = epoch.current;
    const active = () => repo.current === target && epoch.current === token;
    if (!target?.member || !transport) return;
    setBusy(true);
    const guest = new GuestRepository(samples);
    try {
      await guest.initialize();
      if (!active()) return;
      await sync();
      if (!active()) return;
      const result = await importGuest(guest, target, transport, active);
      if (active()) {
        await refresh(target);
        if (result.status === "applied") setError("");
      }
      return result;
    } catch (e) {
      if (active()) {
        const code = e instanceof Error ? e.message : "";
        const source = e instanceof ImportWorkflowError ? "import" : "storage";
        setError(
          source === "storage"
            ? "저장하지 못했습니다. 기록 저장소와 백업을 확인한 뒤 가져오기를 재개해주세요."
            : code === "auth_required"
              ? "인증이 만료되었습니다. 다시 로그인 후 가져오기를 재개해주세요."
              : code.startsWith("import_verification")
                ? "서버와 기기의 기록을 확인하지 못했습니다. 원본과 중단 지점을 보존했으니 동기화 후 재개해주세요."
                : /[가-힣]/.test(code)
                  ? code
                  : "가져오기에 실패했습니다. 원본과 중단 지점은 보존됩니다. 연결을 확인하고 재개해주세요.",
          source,
        );
        try { await refresh(target); } catch {
          if (active()) setError("저장소를 열지 못했어요. 기록과 백업을 확인해주세요.", "storage");
        }
      }
      return undefined;
    } finally {
      guest.close();
      if (active()) setBusy(false);
    }
  };
  const resolve = async (c: Conflict, local: boolean) => {
    const target = repo.current,
      token = epoch.current;
    if (!target) return;
    await target.resolve(c, local);
    if (repo.current !== target || epoch.current !== token) return;
    await refresh(target);
    await sync();
    if (
      repo.current === target &&
      epoch.current === token &&
      (await target.state()).importJournal
    )
      await migrate();
  };
  const acknowledgeRecovery = async () => {
    const target = repo.current,
      token = epoch.current;
    if (!target) return;
    await backup();
    if (repo.current !== target || epoch.current !== token) return;
    if (
      window.confirm(
        "백업한 원본은 보존됩니다. 유효한 행만 사용하고 복구 항목은 백업에 남긴 상태로 이전을 허용할까요?",
      )
    ) {
      if (repo.current !== target || epoch.current !== token) return;
      await target.acknowledgeRecovery();
      await refresh(target);
    }
  };
  const restore = async (content: string) => {
    const target = repo.current, token = epoch.current;
    const active = () => !!target && isBackupScopeCurrent(target, token) &&
      !deletionInFlight.current && !widgetLogoutPending.current;
    if (!target || !active()) throw Error("현재 계정의 저장소가 준비된 뒤 복원해주세요.");
    // Reject corrupt/wrong-account input before exporting the safety backup.
    parseRestorableState(content, target.scope);
    await backup();
    if (!active()) throw Error("계정이 변경되어 작업을 중단했습니다.");
    await target.restoreBackup(content, active);
    if (!active()) throw Error("계정이 변경되어 작업을 중단했습니다.");
    await refresh(target);
    if (androidPackaged) coordinator.current?.start();
    else void sync(false);
  };
  const changeTimezone = async (timezone: string) => {
    const target = repo.current,
      transport = cloud.current,
      token = epoch.current;
    if (!target || !transport) return;
    const { data, error } = await supabase()
      .from("profiles")
      .select("version")
      .single();
    if (error) throw error;
    if (repo.current !== target || epoch.current !== token)
      throw Error("계정이 변경되어 작업을 중단했습니다.");
    await transport.rpc("change_timezone", {
      p_timezone: timezone,
      p_version: data.version,
    });
    if (repo.current !== target || epoch.current !== token)
      throw Error("계정이 변경되어 작업을 중단했습니다.");
    await sync();
    await ensureDay();
  };
  const logout = async () => {
    const r = repo.current;
    if (!r?.member || widgetLogoutPending.current || deletionInFlight.current) return;
    const unblockWidget = androidPackaged ? blockWidgetPractice(localStorage) : () => {};
    widgetLogoutPending.current = true;
    try {
    const token = epoch.current;
    await sync();
    if (repo.current !== r || epoch.current !== token) return;
    const s = await r.state();
    if (
      s.outbox.length ||
      s.conflicts.some((c) => !c.resolved) ||
      s.importJournal || s.sync?.finalPullPending
    ) {
      await backup();
      if (
        !window.confirm(
          nativeBackupExport
            ? "미전송 기록이 있습니다. JSON 백업을 외부 저장소에 실제로 저장했는지 확인하셨나요? 확인했다면 회원 캐시를 지우고 로그아웃합니다."
            : "미전송 기록 또는 충돌 사본을 백업했습니다. 이 기기의 회원 캐시를 지우고 로그아웃할까요?",
        )
      )
        return;
    }
    if (repo.current !== r || epoch.current !== token) return;
    const verifiedBeforeLogout = androidPackaged && currentLocalMember(r, token);
    engine.current?.stop();
    setSnapshot(null);
    try {
      localStorage.removeItem(VERIFIED_USER_KEY);
    } catch {}
    try {
      const { error: logoutError } = await supabase().auth.signOut({
        scope: "local",
      });
      if (logoutError) throw logoutError;
    } catch (logoutError) {
      if (repo.current === r && epoch.current === token && cloud.current) {
        const memberId = r.scope.slice("member:".length);
        // SDK local sign-out normally removes the session and emits SIGNED_OUT
        // even if remote revocation fails. Only recover a still-present,
        // previously verified same-account session, never resurrect one.
        const retained = androidPackaged && verifiedBeforeLogout
          ? readAndroidLocalIdentity({getItem: key => {
              const stored = localStorage.getItem(key);
              return key === VERIFIED_USER_KEY && stored === null ? memberId : stored;
            }})
          : null;
        if (!androidPackaged || (retained?.kind === "member" && retained.user.id === memberId)) {
          try { localStorage.setItem(VERIFIED_USER_KEY, memberId); } catch {}
          if (!androidPackaged || currentLocalMember(r, token)) {
            engine.current = new SyncEngine(r, cloud.current, androidPackaged ?
              {singlePullWhenIdle:true,active:()=>currentLocalMember(r, token)} : {});
            try { await refresh(r); }
            finally {
              // The identity gate can consume an expired timer while signOut
              // is pending. Re-arm even if localRevision did not change.
              // start() preserves backoff/terminal state and single-flight.
              if (androidPackaged && currentLocalMember(r, token))
                coordinator.current?.start();
            }
          }
        }
      }
      throw logoutError;
    }
    // Another tab, widget or unfinished sync may have written after the
    // user approved the backup. Never purge such a newer snapshot.
    const memberId = r.scope.slice("member:".length);
    let cleared = false;
    try {
      cleared = await LocalRepository.purgeScopeIfUnchanged(r.scope, s, () =>
        localStorage.getItem(VERIFIED_USER_KEY) !== memberId &&
        !(activeIdentity.current === memberId && repo.current !== r));
    } catch { /* Preserve the cache if we cannot verify safe cleanup. */ }
    if (!cleared) setLogoutNotice("로그아웃했어요. 변경되었거나 정리가 끝나지 않은 회원 기록은 이 기기에 남겼어요. 같은 계정으로 다시 로그인해 확인해주세요.");
    } finally { widgetLogoutPending.current = false; unblockWidget(); }
  };
  const deleteAccount = async (password: string, expectedUserId: string) => {
    const r = repo.current;
    if (deletionInFlight.current || widgetLogoutPending.current || !r?.member || r.scope !== "member:" + expectedUserId || user?.id !== expectedUserId)
      throw Error("로그인 계정을 확인한 뒤 다시 시도해 주세요.");
    const unblockWidget = androidPackaged ? blockWidgetPractice(localStorage) : () => {};
    deletionInFlight.current = true;
    setDeletingAccount(true);
    const client = supabase();
    try {
      // Do not discard unsynced data or invalidate a usable session on a
      // rejected request. Only a confirmed hard-delete permits local purge.
      await requestAccountDeletion(client, expectedUserId, password);
      deletedIdentity.current = expectedUserId;
      const isDeletedAccountActive = () => activeIdentity.current === expectedUserId;
      if (isDeletedAccountActive()) {
        widgetIdentityReady.current = false;
        engine.current?.stop();
        setSnapshot(null);
      }
      let localCleanupOk = true;
      try { clearDeletedMemberLocalData(localStorage, expectedUserId); }
      catch { localCleanupOk = false; }
      try { await LocalRepository.purgeScope(r.scope); }
      catch { localCleanupOk = false; }
      try {
        const { data: { session } } = await client.auth.getSession();
        if (session?.user.id === expectedUserId) {
          const { error } = await client.auth.signOut({ scope: "local" });
          if (error) localCleanupOk = false;
        }
      } catch { localCleanupOk = false; }
      if (isDeletedAccountActive() || (androidPackaged && activeIdentity.current === undefined &&
          readAndroidLocalIdentity(localStorage).kind === "guest"))
        await switchIdentity.current?.(null);
      if (activeIdentity.current === null) setDeletionNotice(localCleanupOk
        ? "회원 탈퇴가 완료되었어요."
        : "회원 탈퇴는 완료되었어요. 기기의 회원 기록 정리를 확인해 주세요.");
    } finally {
      deletionInFlight.current = false;
      unblockWidget();
      setDeletingAccount(false);
      coordinator.current?.foregroundChanged();
    }
  };
  const [archiveRetry,retryArchive]=useState(0);
  const [archivePhase,archiveStatus]=useState<"loading"|"failed"|"ready">("ready");
  const account=user?.id, recordDay=snapshot?.day, sealed=snapshot?.state.recapV1;
  const boundary=recordDay?boundaryFor(recordDay):"";
  const cached=sealed?.canonical&&sealed.owner===account?sealed?.boundary:undefined;
  const connected=!!cloud.current&&!!snapshot?.state.hydrated;
  useEffect(()=>{
    const r=repo.current,transport=cloud.current,token=epoch.current;
    if(!connected||!account||!boundary||!r||r.scope!=="member:"+account||!online||!transport||(cached&&cached>=boundary)){
      archiveStatus("ready");return;
    }
    let cancelled=false;
    const active=()=>!cancelled&&epoch.current===token&&repo.current===r&&cloud.current===transport;
    archiveStatus("loading");
    void syncReports(account,(args,writer)=>{
      if(!active())throw Error("account_changed");
      return transport.rpc<ReportPage>(writer ?? "recap_reports_v1",args);
    },after=>{
      if(!active())throw Error("account_changed");
      return transport.rpc<SealBatch>("recap_seals_v1",{p_after:after});
    },sealed).then(async archive=>{
      if(!active())return;
      // A stale server boundary must stay retryable; never replace newer local results.
      if (archive.boundary < boundary) throw Error("recap_stale");
      await r.mutate(s=>{
        if(!active())throw Error("account_changed");
        if(!s.recapV1?.canonical||s.recapV1.owner!==account||s.recapV1.boundary<archive.boundary)s.recapV1=archive;
      });
      if(active())archiveStatus("ready");
    }).catch(()=>{if(active())archiveStatus("failed");});
    return ()=>{cancelled=true};
  },[account,boundary,cached,online,connected,archiveRetry]);
  return {
    archivePhase,reloadArchive:()=>retryArchive(n=>n+1),
    snapshot,
    user,
    error,
    errorSource,
    status: snapshot ? syncStatus(!!user, snapshot.state) : statusMessage,
    busy,
    online,
    startupPhase,
    syncInProgress: !!snapshot && syncProgress !== null && syncProgress.engine === engine.current,
    syncPhase: snapshot && syncProgress && syncProgress.engine === engine.current ? syncProgress.phase : null,
    deletingAccount,
    deletionNotice,
    logoutNotice,
    storageEpoch: backupEpoch,
    deleteAccount,
    setHabits,
    saveWeekly,
    correctDaily,
    chooseCollection,
    claimCollection,
    observeCollectionMilestone,
    applyWidgetPractice,
    ensureDay,
    backup,
    legacyBackupAvailable,
    backupLegacy,
    sync,
    previewImport,
    migrate,
    resolve,
    logout,
    acknowledgeRecovery,
    restore,
    changeTimezone,
  };
}
