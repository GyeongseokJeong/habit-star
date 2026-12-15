import { weeklyAlarms } from "../../lib/habits/weekly-reminders";
import { readAndroidLocalIdentity } from "../../lib/supabase/android-local-identity";
import { LocalRepository } from "../../lib/habits/repository";
import { wantsBackgroundBackup } from "../../lib/habits/sync-queue";
import { buildWidgetActionProjection, buildWidgetSummary, widgetExpiry, type WidgetSummary } from "../../lib/habits/widget-summary";
import { newWidgetCommandGeneration, recoverableWidgetProjection } from "../../lib/habits/widget-command-recovery";
import { readWidgetCommandGeneration, writeWidgetCommandGeneration } from "./widget-command-generation";
import { isReminderSnapshotReady } from "../notifications/guest-reminder-readiness.js";
import { effectiveHabitReminderOptIn, hasConfiguredHabitReminders } from "../notifications/habit-reminder-intent.js";
import { buildScopedReminderPlan, diffScopedNotifications } from "../notifications/scoped-reminder-runtime.js";
import { hasEnabledWrapup, normalizeWrapupSettings, WRAPUP_GROUPS, WRAPUP_TIMES } from "../notifications/wrapup-reminders.js";
import { HABIT_REMINDER_OPT_IN_KEY, WRAPUP_REMINDER_STORAGE_PREFIX } from "./reminder-preferences";

type ReminderNotification = ReturnType<typeof diffScopedNotifications>["schedule"][number];
export type MaintenanceResult =
  | {status:"not-ready" | "error"}
  | {status:"ready"; nextAt: number; backupPending?: true; backupNewWork?: true; summary?: WidgetSummary;
      reminders?: {scope: string; day: string; timeZone: string; exact: boolean; enabled: boolean; notifications: ReminderNotification[]}};

/** Offline, request-bound maintenance of an EXISTING scope. Opening a widget
 * or an alarm must never create an account/store, ask for permissions, refresh
 * credentials, or send pending operations. The only original-data mutation
 * is the same idempotent daily seed used when opening the app. */
export async function runOfflineMaintenance(input: {
  origin: string; deadline: number; storage: Pick<Storage,"getItem">;
  nativeAllowed: () => boolean; widgetAllowed: () => boolean;
  widgets: boolean; directPractice: boolean; reminders: boolean; exact: boolean;
}): Promise<MaintenanceResult> {
  let repo: LocalRepository | undefined;
  try {
    const {origin,deadline,storage,nativeAllowed} = input;
    if (origin !== "https://localhost" || !Number.isFinite(deadline) ||
        deadline <= Date.now() || deadline - Date.now() > 8000 ||
        (!input.widgets && !input.reminders) || !nativeAllowed()) return {status:"not-ready"};
    const identity = readAndroidLocalIdentity(storage);
    if (identity.kind === "unverified") return {status:"not-ready"};
    const memberId = identity.kind === "member" ? identity.user.id : null;
    const scope = memberId ? "member:" + memberId : "guest";
    const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const allowed = () => Date.now() < deadline && identity.unchanged() && nativeAllowed() &&
      deviceZone === Intl.DateTimeFormat().resolvedOptions().timeZone &&
      (input.reminders || input.widgets && input.widgetAllowed());
    if (!allowed()) return {status:"not-ready"};
    repo = new LocalRepository(scope, () => [], undefined, deviceZone, true);
    const state = await repo.state();
    if (memberId && !state.hydrated || !allowed()) return {status:"not-ready"};
    await repo.ensureDay(allowed);
    const snapshot = await repo.loadToday();
    if (!allowed() || !isReminderSnapshotReady(snapshot, memberId)) return {status:"not-ready"};
    snapshot.weeklyReminders=weeklyAlarms(snapshot);
    const timeZone = memberId ? snapshot.state.timezone : deviceZone;
    const now = new Date(), nextAt = widgetExpiry(now, timeZone);
    const result: MaintenanceResult = {status:"ready", nextAt};
    const widgetGuard = () => allowed() && input.widgetAllowed();
    if (input.widgets && widgetGuard()) {
      const display = buildWidgetSummary(snapshot, memberId, now);
      if (display) {
        result.summary=display;
        if (input.directPractice) {
          try {
            const projection = buildWidgetActionProjection(snapshot, memberId, now);
            if (projection.summary && projection.commands.size) {
              // Preserve working keys when the same day/revision is refreshed.
              const current = await readWidgetCommandGeneration(origin);
              const generation = current?.expiresAt === nextAt ? current : newWidgetCommandGeneration(projection.summary);
              const recovered = await recoverableWidgetProjection(projection, generation);
              if (!widgetGuard()) return {status:"not-ready"};
              await writeWidgetCommandGeneration(origin, generation, widgetGuard);
              if (!widgetGuard()) return {status:"not-ready"};
              result.summary = recovered.summary ?? display;
            }
          } catch { /* display only: never issue uncommitted action keys */ }
        }
      }
    }
    let prefsUnchanged = () => true;
    if (input.reminders) {
      try {
        const optRaw = storage.getItem(HABIT_REMINDER_OPT_IN_KEY);
        const wrapRaw = storage.getItem(WRAPUP_REMINDER_STORAGE_PREFIX + scope);
        // Distinguish a corrupted preference from explicit opt-out.
        if (optRaw !== null && optRaw !== "1" && optRaw !== "0") throw Error("invalid-purpose");
        const parsed = wrapRaw === null ? null : JSON.parse(wrapRaw);
        if (wrapRaw !== null && (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
            Object.keys(parsed).some(group => !WRAPUP_GROUPS.includes(group) ||
              typeof parsed[group]?.enabled !== "boolean" || !WRAPUP_TIMES[group as keyof typeof WRAPUP_TIMES].includes(parsed[group]?.time))))
          throw Error("invalid-purpose");
        const wrapupSettings = normalizeWrapupSettings(parsed);
        const habitOptIn = effectiveHabitReminderOptIn(optRaw === null ? null : optRaw === "1", snapshot);
        const enabled = habitOptIn && hasConfiguredHabitReminders(snapshot) || hasEnabledWrapup(wrapupSettings);
        const plan = buildScopedReminderPlan({ day:snapshot.day, timeZone, weeklyReminders:snapshot.weeklyReminders, habits:snapshot.habits },
          {scope, now, habitOptIn, wrapupSettings});
        const notifications = diffScopedNotifications([],plan,{exact:input.exact}).schedule;
        prefsUnchanged = () => optRaw === storage.getItem(HABIT_REMINDER_OPT_IN_KEY) &&
          wrapRaw === storage.getItem(WRAPUP_REMINDER_STORAGE_PREFIX + scope);
        if (!prefsUnchanged()) return {status:"not-ready"};
        result.reminders = {scope,day:snapshot.day,timeZone,exact:input.exact,enabled,notifications};
      } catch { /* malformed settings never cancel current reservations */ }
    }
    // Account/clock/revision/generation changes during async projection make
    // the entire output stale. No prior-day handles or alarms are published.
    const fresh = await repo.loadToday();
    if (!allowed() || fresh.day !== snapshot.day || fresh.state.localRevision !== snapshot.state.localRevision ||
        fresh.state.timezone !== snapshot.state.timezone ||
        !isReminderSnapshotReady(fresh, memberId) || Date.now() >= nextAt) return {status:"not-ready"};
    if (!prefsUnchanged()) delete result.reminders;
    if (!widgetGuard()) delete result.summary;
    // Re-read the durable queue even when the previous seed already committed
    // but its result never reached native. Distinguish new work from recovery
    // so a cloud-triggered projection refresh cannot create a scheduling loop.
    if (memberId && wantsBackgroundBackup(fresh.state)) {
      result.backupPending = true;
      if (fresh.state.localRevision !== state.localRevision) result.backupNewWork = true;
    }
    return result;
  } catch { return {status:"error"}; }
  finally { repo?.close(); }
}
