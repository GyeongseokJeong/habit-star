import { recordDayKey } from "./record-day.js";
import { WeeklyBook } from "./weekly";
import { weekStart } from "./weekly-policy";
import { entityKey, isScheduled } from "./domain";
import { startupDataReady, routinePeriod, type RoutinePeriod } from "./time-tab";
import type { Snapshot } from "./repository";
import { getFirstUseState } from "./onboarding";
import { sortHabitsForDisplay } from "./display-order";
import { createWidgetPracticeCommand, widgetPracticeTargetRating, type WidgetPracticeCommand } from "./widget-practice";

export type WidgetRow = { title: string; icon: string; group: RoutinePeriod; completed: boolean; actionKey?: string };
export type WidgetSummary = { ready: true; day: string; expiresAt: number; timezone: string; rows: WidgetRow[] };

/** First millisecond of next local record day (05:00), including DST. */
export function widgetExpiry(now: Date, timezone?: string): number {
  const day = recordDayKey(now, timezone);
  let low = now.getTime(), high = low + 36 * 3600000;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (recordDayKey(new Date(middle), timezone) === day) low = middle;
    else high = middle;
  }
  return high;
}

/** Display-only projection: no record IDs, notes, identity, tokens or growth data. */
export function buildWidgetSummary(snapshot: Snapshot | null, memberId: string | null, now = new Date()): WidgetSummary | null {
  if (!snapshot || !startupDataReady(Boolean(memberId), snapshot) ||
      !Object.hasOwn(snapshot.history, snapshot.day)) return null;
  const timezone = memberId ? snapshot.state.timezone : Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (snapshot.day !== recordDayKey(now, timezone)) return null;
  const scheduled = widgetHabits(snapshot, memberId);
  // Canonical time order: Android applies each widget's display mode after
  // publication, without altering the shared projection or command mapping.
  return { ready: true, day: snapshot.day, expiresAt: widgetExpiry(now, timezone), timezone,
    rows: [...scheduled.map(h => ({ title: h.title, icon: h.icon, group: routinePeriod(h), completed: h.completed })), ...weeklyRows(snapshot).map(item=>item.row)] };
}

function weeklyRows(snapshot: Snapshot) {
  const book = new WeeklyBook(snapshot.state);
  const day = snapshot.day;
  const results: {row: WidgetRow; habit: string; revision: string; readOnly?: boolean}[] = [];
  if (!book.complete) return results;
  for (const w of book.weeks(weekStart(day),day)) {
    const {title,icon,widget} = w.settings;
    const group = routinePeriod(w.settings);
    if (w.rule.mode==="limit" && !widget) continue;
    const current = book.daily(w.habit,day);
    if (!current) continue;
    const achieved = w.status === "achieved";
    const completed = achieved || (w.rule.once && !!current.count);
    const base = {habit:w.habit,revision:current.revision};
    const label = title + " · " + w.count + "/" + w.rule.n + (w.rule.mode==="limit" ? " 이하" : achieved ? " 달성" : "");
    // A completed goal can only undo an actual practice from today.
    results.push({...base,readOnly:achieved && !current.count,row:{title:label,icon,group,completed}});
    if (!achieved && !w.rule.once && current.count) results.push({...base,row:{title:title+" · 1회 취소",icon:"↶",group,completed:true}});
  }
  return results;
}

function widgetHabits(snapshot: Snapshot, memberId: string | null) {
  const samples = getFirstUseState(snapshot, Boolean(memberId)).sampleIds;
  return sortHabitsForDisplay(snapshot.habits.filter(h => !samples.has(h.id) && isScheduled(h, snapshot.day)));
}

/** Experimental debug projection. Commands stay in the living WebView only.
 * A launcher row receives a random handle, never a scope, habit ID or rating.
 * Rebuilding the projection invalidates handles from previous snapshots.
 */
export function buildWidgetActionProjection(snapshot: Snapshot, memberId: string | null, now = new Date()) {
  const summary = buildWidgetSummary(snapshot, memberId, now);
  const commands = new Map<string, WidgetPracticeCommand>();
  if (!summary) return { summary, commands };
  const scope = memberId ? "member:" + memberId : "guest";
  const habits = widgetHabits(snapshot, memberId);
  for (const [index, habit] of habits.entries()) {
    const command = createWidgetPracticeCommand(snapshot, scope, habit.id);
    if (!command || widgetPracticeTargetRating(command) === null) continue;
    const key = crypto.randomUUID();
    commands.set(key, command);
    summary.rows[index].actionKey = key;
  }
  const version = snapshot.state.entities[entityKey("days",snapshot.day,snapshot.day)]?.version;
  if (version !== undefined && !snapshot.state.conflicts.some(c=>!c.resolved)) {
    for (const [index,item] of weeklyRows(snapshot).entries()) {
      if (item.readOnly) continue;
      const key = crypto.randomUUID();
      commands.set(key,{scope, day:snapshot.day, habitId:item.habit, version,
        revision:snapshot.state.localRevision ?? 0, weeklyRevision:item.revision,
        expectedCompleted:item.row.completed, expectedRating:0, completed:!item.row.completed});
      summary.rows[habits.length+index].actionKey=key;
    }
  }
  return { summary, commands };
}
