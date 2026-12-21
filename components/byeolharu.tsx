"use client";

import { weeklyAlarms, WEEKLY_CLOSE } from "@/lib/habits/weekly-reminders";
import { WeeklyBook, canConfirm, type WeeklyCommand } from "@/lib/habits/weekly";
import { validRule, weekStart, type Rule } from "@/lib/habits/weekly-policy";
import { same } from "@/lib/habits/domain";
import { addCalendarDays as shift } from "@/lib/habits/record-day";
import { CompletedGroup } from "./completed-group";
import { CheckSparkles, playCheckSparkles } from "./check-sparkles";
import { useHomeNotice } from "./home-notice";
import { HABIT_ICONS, QUICK_HABIT_ICONS, QUICK_TEMPLATES, TEMPLATE_GROUPS, type HabitTemplate } from "@/lib/habits/habit-templates";
import { ruleLabel, ruleUnit, limitActivity } from "@/lib/habits/weekly-labels";
import {useWeekWelcome,WeekNotice} from "./week-welcome";
import { WeekOverview } from "./week-overview";
import { WeeklyReview } from "./week-review";
import { WeeklyConfirmation } from "./week-confirmation";
import {weekRange, summarizeGoals} from "@/lib/habits/week-trend";
import { ReviewNav, type ReviewTab } from "./review-nav";
import { openAnnual, seen, seenKey, lastYear } from "./recap-preferences";
import { previousMonth } from "@/lib/habits/recap";
import { WeeklySection, WeeklyDetail, dateLabel, type WeeklyPage } from "./weekly-habits";
import type { NativeStarlightSave } from "@/lib/constellation/starlight-png";

import {
  createRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowDownToLine,
  Check,
  CalendarDays,
  BellRing,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  LayoutGrid,
  Info,
  ChartNoAxesColumn,
  Leaf,
  Moon,
  Pencil,
  Plus,
  Sparkles,
  Star,
  Sun,
  Sunrise,
  Trash2,
  X,
} from "lucide-react";

import {
  type Habit,
  type HabitSettingsPatch,
  type DailyRecordPatch,
  type TimeGroup,
  type History,
  applyHabitSettings,
  applyDailyRecord,
  dateKey,
  isScheduled,
  stats,
} from "@/lib/habits/domain";
import {calendarReturn,type CalendarReturn} from "./recap-preferences";
import { RecapArchive, type ArchiveView, type Browse } from "./recap-archive";
import { RecapCache } from "./use-recap-card";
import { RecapEntries, RecapPage } from "./recap-page";
import { closedPeriod } from "@/lib/habits/recap";
import { CalendarFootprint, type RecapSource } from "./calendar-recap";
import { CalendarDay } from "./calendar-day";
import { CalendarWeeks } from "./calendar-weeks";
import { CalendarFilter } from "./calendar-filter";
import { calendarSummary, choiceKey, rate, type CalendarChoice } from "@/lib/habits/calendar-summary";
import { dailyStarlight } from "@/lib/habits/daily-starlight";
import { actualPracticeHistory } from "@/lib/habits/practice-statistics";
import { buildHabitTimelines } from "@/lib/habits/habit-timeline";
import { HabitTimelineView, HabitTimelinePicker } from "@/components/habit-timeline-view";
import { useHabitApp } from "@/lib/habits/use-habit-app";
import { hasUnsavedHabitSettings, hasUnsavedDailyRecord } from "@/lib/habits/unsaved-draft";
import { AppUpdateNotice } from "@/components/app-update-notice";
import type { NativeUpdateControls } from "@/lib/habits/native-app-update";
import type { NativeReminderControls } from "@/lib/habits/native-reminder-controls";
import { resolveHabitReminder, type HabitReminderNavigation } from "@/lib/habits/reminder-navigation";
import { alarmForSelectedTime } from "@/lib/habits/alarm-default-policy";
import { scheduledTimeGroup, timeForSelectedGroup } from "@/lib/habits/habit-editor-time";
import { AccountPanel, type AccountPage } from "@/components/account/account-panel";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useReminderPermissionGuide } from "@/components/reminder-permission-dialog";
import { THEME_PREFERENCE_KEY, parseThemePreference, resolveTheme, type ThemePreference } from "@/lib/theme-preference";
import { allocateCollectionGrowth, lockedCollectionId, needsFirstCollectionChoice, storedCollectionPeak } from "@/lib/constellation/collection-growth";
import { COLLECTION_FIRST_CHOICE_POINTS, COLLECTION_CHOICE_INTERVAL } from "@/lib/constellation/collection-choice-policy";
import { collectionArt, BASE_COLLECTIONS, DEFAULT_COLLECTION, resolveCollection, collectionAccess } from "@/lib/constellation/collections";
import { FirstCollectionDialog } from "@/components/constellation-collection-selector";
import { StarlitHero } from "@/components/starlit-hero";
import { calendarDayKey, recordDayKey, zonedParts } from "@/lib/habits/record-day.js";
import { countEarlierPendingHabits, countOtherPendingHabits, initialRoutineTab, startupDataReady, visibleInRoutine, type RoutinePeriod } from "@/lib/habits/time-tab";
import { getFirstUseState, canCelebrateFirstPractice } from "@/lib/habits/onboarding";
import { sortHabitsForDisplay } from "@/lib/habits/display-order";
import { ConstellationGrowthView } from "@/components/constellation-growth-view";
import { calculateConstellationGrowth, earnedStageFromCompletion } from "@/lib/constellation/growth";
import { getConstellationStage } from "@/lib/constellation/art";
import { prioritize, type Item } from "@/lib/habits/review";
import { hasMemoKeyword, toggleMemoKeyword } from "@/lib/habits/memo-keywords";
import { HabitReview, HomeInsight, type HomeHistory } from "@/components/weekly-reflection-view";
import { StarlitClosingFooter } from "@/components/starlit-closing-footer";
import { SyncNotice } from "@/components/sync-notice";
import { StarlightLoading, StarlightSyncProgress } from "@/components/starlight-loading";
import { startupLoadingView } from "@/lib/habits/starlight-loading";
export type { Habit, TimeGroup } from "@/lib/habits/domain";
const COMPLETION_HOLD_MS = 900;
const FIRST_PRACTICE_MESSAGE = "첫 실천이에요! 작은 시작이 빛나요.";
const FIRST_PRACTICE_SEEN_KEY = "byeolharu_first_practice_celebrated_v1:";
type Tab = "all" | RoutinePeriod | "matrix";
type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};
const GROUPS = {
  morning: {
    name: "아침",
    icon: Sunrise,
    greeting: "지금은 상쾌한 아침 루틴 시간이에요",
    range: "05:00 – 11:00",
  },
  day: {
    name: "낮",
    icon: Sun,
    greeting: "지금은 활기찬 낮 루틴 시간이에요",
    range: "11:00 – 17:00",
  },
  night: {
    name: "밤",
    icon: Moon,
    greeting: "지금은 차분한 밤 루틴 시간이에요",
    range: "17:00 – 05:00",
  },
};
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];
const REPEAT_PRESETS = [
  { label: "매일", days: WEEKDAYS },
  { label: "평일", days: WEEKDAYS.slice(0, 5) },
  { label: "주말", days: WEEKDAYS.slice(5) },
];
const uid = () => crypto.randomUUID();
// Do not seed new installations. Legacy examples keep their original IDs and
// remain removable through the existing explicit cleanup flow.
const initialHabits = (): Habit[] => [];

function Modal({
  period,
  title,
  children,
  onClose,
  onEscape,
  onBack,
  backLabel = "내 계정으로",
  accountScreen = false,
  scrollKey,
  wide = false,
  fallbackFocusId,
  onOriginRemoved,
}: {
  period?: string;
  title: string;
  children: ReactNode;
  onClose: () => void;
  onEscape?: () => void;
  onBack?: () => void;
  backLabel?: string;
  accountScreen?: boolean;
  scrollKey?: string;
  wide?: boolean;
  fallbackFocusId?: string;
  onOriginRemoved?: (origin: HTMLElement) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  // Keep the account header fixed while each detail page starts at its top.
  useLayoutEffect(() => {
    if (!accountScreen && scrollKey === undefined) return;
    if (accountScreen) {
      const content = ref.current?.querySelector<HTMLElement>(".account-screen-body");
      if (content) content.scrollTop = 0;
    } else {
      ref.current?.scrollTo({ top: 0 });
    }
    if (ref.current?.open) titleRef.current?.focus({ preventScroll: true });
  }, [accountScreen, scrollKey]);
  useEffect(() => {
    const dialog = ref.current;
    const previousFocus = document.activeElement;
    dialog?.showModal();
    if (accountScreen) titleRef.current?.focus({ preventScroll: true });
    const original = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = original;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus();
      } else if (onOriginRemoved && previousFocus instanceof HTMLElement) {
        onOriginRemoved(previousFocus);
      } else if (fallbackFocusId) {
        // A saved reflection may move its card into the folded completed list.
        document.getElementById(fallbackFocusId)?.focus();
      }
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? "wide" : ""} ${accountScreen ? "account-screen" : ""}`}
      aria-labelledby="modal-title"
      onCancel={(e) => { e.preventDefault(); (onEscape ?? onClose)(); }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const rect = ref.current.getBoundingClientRect();
          if (
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom
          )
            onClose();
        }
      }}
    >
      <div className="modal-top">
        {onBack && <button type="button" className="icon-button modal-back" aria-label={backLabel} onClick={onBack}><ChevronLeft size={21} aria-hidden="true"/></button>}
        <h2 id="modal-title" ref={titleRef} tabIndex={accountScreen || scrollKey !== undefined ? -1 : undefined}>{title}</h2>
        {period && <small>{period}</small>}
        <button className="icon-button" aria-label="닫기" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      {accountScreen ? <div className="account-screen-body">{children}</div> : children}
    </dialog>
  );
}


/** Android unsaved changes use the shared Starlit Warmth confirmation. */
function UnsavedChangesPrompt({ onContinue, onDiscard }: {
  onContinue: () => void;
  onDiscard: () => void;
}) {
  return (
    <ConfirmDialog
      title="저장하지 않고 나갈까요?"
      description="작성 중인 변경사항이 사라져요."
      cancelLabel="계속 작성"
      confirmLabel="변경사항 버리기"
      onCancel={onContinue}
      onConfirm={onDiscard}
    />
  );
}

function HabitEditor({
  habit, weekly, today,
  defaultGroup,
  initialTemplate,
  onSave,
  onDelete,
  onClose,
  nativeAlarmEditor = false,
  nativeAlarmActive = false,
  nativeAlarmIntentEnabled = false,
  isCurrentEditorScope: isParentEditorScope = () => true,
  onEnsureNativeAlarm,
  onCheckNativePermissions,
  onRequestPermission,
  onDismissPermission,
  guardUnsaved = false,
  onOriginRemoved,
  fallbackFocusId,
}: {
  habit?: Habit;
  weekly?: ReturnType<WeeklyBook["definition"]>;
  today: string;
  defaultGroup: RoutinePeriod;
  initialTemplate?: HabitTemplate;
  onSave: (draft: HabitSettingsPatch, meta?: { alarmPermissionDenied: boolean; alarmPermissionDeferred?: boolean; rule: Rule | null; widget: boolean; revision?: string }) => Promise<void>;
  onDelete?: () => void;
  onClose: () => void;
  nativeAlarmEditor?: boolean;
  nativeAlarmActive?: boolean;
  nativeAlarmIntentEnabled?: boolean;
  isCurrentEditorScope?: () => boolean;
  onEnsureNativeAlarm?: () => Promise<boolean>;
  onCheckNativePermissions?: NativeReminderControls["onCheckPermissions"];
  onRequestPermission?: NativeReminderControls["onRequestPermission"];
  onDismissPermission?: () => void;
  guardUnsaved?: boolean;
  onOriginRemoved?: (origin: HTMLElement) => void;
  fallbackFocusId?: string;
}) {
  const editorMounted = useRef(false);
  useEffect(() => { editorMounted.current = true; return () => { editorMounted.current = false; }; }, []);
  const isCurrentEditorScope = () => editorMounted.current && isParentEditorScope();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [alarmChecking, setAlarmChecking] = useState(false);
  const alarmCheckingRef = useRef(false);
  const [alarmTouched, setAlarmTouched] = useState(false);
  const [alarmNotice, setAlarmNotice] = useState("");
  const permissionGuide = useReminderPermissionGuide();
  // Once per deliberate ON/time change, not once for the toggle and again for
  // saving that same draft. A changed time is a new relevant action.
  const alarmCheckedTime = useRef<string | undefined>(undefined);
  const enableNativeAlarm = async (activateDevice: boolean) => {
    if (!onCheckNativePermissions || !onEnsureNativeAlarm || !isCurrentEditorScope()) return false;
    const checked = await onCheckNativePermissions();
    if (!isCurrentEditorScope() || checked.permissionState === "unknown") return false;
    const needsDisplay = checked.permissionState !== "granted";
    if (needsDisplay || checked.exactPermission === "denied") {
      if (!onRequestPermission || !onDismissPermission) return false;
      const accepted = await permissionGuide.ask(checked,
        isCurrent => onRequestPermission(() => isCurrent() && isCurrentEditorScope()), onDismissPermission);
      // Dismissal of optional exact access never blocks ordinary reminders.
      if (!isCurrentEditorScope() || (needsDisplay && !accepted)) return false;
      if ((await onCheckNativePermissions()).permissionState !== "granted" || !isCurrentEditorScope()) return false;
    }
    // Permission recovery and existing ON time edits are not device opt-in.
    // Only a newly enabled alarm can deliberately change the device preference.
    if (activateDevice && (!nativeAlarmActive || needsDisplay) && !await onEnsureNativeAlarm()) return false;
    return isCurrentEditorScope();
  };
  const [moreTemplates, setMoreTemplates] = useState(false);
  const [templateGroup, setTemplateGroup] = useState("기본");
  const [nameEdited, setNameEdited] = useState(false);
  const [templateNotice, setTemplateNotice] = useState("");
  const [moreIcons, setMoreIcons] = useState(false);
  const [timeEdited, setTimeEdited] = useState(false);
  const [periodChosen, setPeriodChosen] = useState(false);
  const [draft, setDraft] = useState<HabitSettingsPatch>(() => ({
    title: habit?.title ?? initialTemplate?.title ?? "",
    icon: habit?.icon ?? initialTemplate?.icon ?? "🌱",
    timeGroup: habit?.timeGroup ?? (defaultGroup === "anytime" ? initialTemplate?.timeGroup ?? "day" : defaultGroup),
    anytime: habit ? !!habit.anytime : defaultGroup === "anytime",
    scheduledTime: habit?.scheduledTime,
    repeatDays: habit?.repeatDays ?? [...WEEKDAYS],
    alarmEnabled: habit?.alarmEnabled ?? false,
  }));
  const initialDraft = useRef(draft);
  const initialWeekly = useRef(weekly).current;
  const preset = initialWeekly?.next ? initialWeekly.next.rule : initialWeekly?.rule ?? null;
  const [mode, setMode] = useState<"daily" | Rule["mode"]>(preset?.mode ?? "daily");
  const [targets, setTargets] = useState({
    goal: preset?.mode==="goal" ? preset : {mode:"goal", once:true, n:3} as Rule,
    limit: preset?.mode==="limit" ? preset : {mode:"limit", once:true, n:2} as Rule,
  });
  const [widget,setWidget] = useState(initialWeekly?.settings.widget ?? false);
  const rule = mode==="daily" ? null : targets[mode];
  const updateRule = (patch: Partial<Rule>) => {
    if(mode!=="daily") setTargets(prev=>({...prev,[mode]:{...prev[mode],...patch}}));
  };
  const activity = mode === "limit" ? limitActivity(draft.title) : "";
  const ruleChanged = !same(rule, initialWeekly?.rule ?? null);
  const max = rule?.once ? mode==="goal" ? 7 : 6 : 99;
  const min = mode==="goal" ? 1 : 0;
  const [discardPrompt, setDiscardPrompt] = useState(false);
  const requestClose = () => {
    if (alarmCheckingRef.current) return;
    if (guardUnsaved && (hasUnsavedHabitSettings(initialDraft.current, draft) || !same(rule,preset) || widget !== !!initialWeekly?.settings.widget)) {
      setDiscardPrompt(true);
      return;
    }
    onClose();
  };
  // A currently selected uncommon or custom icon stays accessible when collapsed.
  const baseIcons = moreIcons ? HABIT_ICONS : QUICK_HABIT_ICONS;
  const visibleIcons = baseIcons.includes(draft.icon) ? baseIcons : [...baseIcons, draft.icon];
  const featuredTemplates = moreTemplates ? TEMPLATE_GROUPS[templateGroup] : QUICK_TEMPLATES;
  const selectedDays = draft.repeatDays ?? WEEKDAYS;
  const matchesPreset = (days: number[]) =>
    WEEKDAYS.filter((day) => selectedDays.includes(day)).join() === days.join();

  const [customDays, setCustomDays] = useState(() => !REPEAT_PRESETS.some(({days}) => matchesPreset(days)));
  const templateToggle = useRef<HTMLButtonElement>(null);
  const iconToggle = useRef<HTMLButtonElement>(null);
  const restorePickerFocus = (toggle: HTMLButtonElement | null) => {
    requestAnimationFrame(() => {
      if (!toggle?.isConnected) return;
      toggle.focus({ preventScroll: true });
      toggle.scrollIntoView({ block: "nearest" });
    });
  };
  const iconChosen = (icon: string) => {
    setDraft(prev => ({ ...prev, icon }));
    if (moreIcons) {
      setMoreIcons(false);
      restorePickerFocus(iconToggle.current);
    }
  };
  const templateChosen = (template: HabitTemplate) => {
    const next = template.rule;
    setMode(next?.mode ?? "daily");
    if (next) setTargets(prev => ({...prev,[next.mode]:next}));
    setWidget(false);
    const preserveName = nameEdited && Boolean(draft.title.trim());
    setTemplateNotice(preserveName ? "작성한 이름은 유지하고 추천 설정만 적용했어요." : "");
    setDraft(prev => {
      // Preserve an explicitly selected period, including a reminder clock
      // that must not reclassify an anytime habit.
      const keepPeriod = timeEdited || periodChosen || (defaultGroup !== "anytime" && !next && template.anytime);
      const anytime = keepPeriod ? prev.anytime : !!template.anytime;
      const timeGroup = keepPeriod ? prev.timeGroup : template.timeGroup;
      const scheduledTime = timeEdited ? prev.scheduledTime :
        anytime ? (prev.alarmEnabled ? prev.scheduledTime : undefined) :
        timeGroup === template.timeGroup ? template.scheduledTime : undefined;
      return {
        ...prev, title: preserveName ? prev.title : template.title, icon: template.icon,
        timeGroup, anytime, scheduledTime,
        alarmEnabled: !!scheduledTime && next?.mode !== "limit" && prev.alarmEnabled,
      };
    });
    if (moreTemplates) {
      setMoreTemplates(false);
      restorePickerFocus(templateToggle.current);
    }
  };
  const scheduledTimeField = (
    <label className="field habit-editor-time-field">
      <span>{draft.anytime ? "알림 시간" : "예정 시간"} <small id="habit-editor-time-optional">{draft.anytime ? "" : "(선택)"}</small></span>
      <input
        type="time"
        aria-label={draft.anytime ? "알림 시간" : "예정 시간"}
        aria-describedby="habit-editor-time-optional"
        value={draft.scheduledTime || ""}
        onChange={(e) => {
          setTimeEdited(true);
          setAlarmNotice("");
          const time = e.target.value;
          setDraft((prev) => ({
            ...prev,
            scheduledTime: time,
            timeGroup: prev.anytime ? prev.timeGroup : scheduledTimeGroup(time) ?? prev.timeGroup,
            alarmEnabled: alarmForSelectedTime({
              isNewHabit: !habit,
              android: nativeAlarmEditor,
              time,
              current: prev.alarmEnabled,
              userToggledAlarm: alarmTouched,
            }),
          }));
        }}
      />
    </label>
  );

  return (
    <Modal
      title={habit ? "습관 수정하기" : "나를 위한 새로운 습관"}
      onClose={requestClose}
      fallbackFocusId={fallbackFocusId}
      onOriginRemoved={onOriginRemoved}
    >
      {discardPrompt && <UnsavedChangesPrompt onContinue={() => setDiscardPrompt(false)} onDiscard={onClose} />}
      {permissionGuide.dialog}
      {confirmDelete && onDelete && (
        <ConfirmDialog
          title="이 습관을 삭제할까요?"
          description={<><span className="confirm-description-line">목록에서는 사라지지만,</span><span className="confirm-description-line">지난 실천 기록은 그대로 남아요.</span></>}
          cancelLabel="유지하기"
          confirmLabel="삭제하기"
          onCancel={() => setConfirmDelete(false)}
          onConfirm={onDelete}
        />
      )}
      {!habit && <p className="modal-description">작은 실천부터, 나만의 속도로 시작해요.</p>}
      <form
        className={habit ? "habit-editor-form" : "habit-editor-form habit-editor-creation-b2"}
        aria-busy={alarmChecking}
        onSubmit={(event) => {
          event.preventDefault();
          if (!draft.title.trim() || (rule && !validRule(rule)) || alarmCheckingRef.current) return;
          alarmCheckingRef.current = true;
          setAlarmChecking(true);
          void (async () => {
            let alarmEnabled = Boolean(nativeAlarmEditor && draft.scheduledTime && draft.alarmEnabled);
            let alarmPermissionDenied = false;
            let alarmPermissionDeferred = false;
            try {
              const relevantAlarmChange = alarmEnabled && (!habit?.alarmEnabled || alarmTouched ||
                (nativeAlarmIntentEnabled && draft.scheduledTime !== habit.scheduledTime));
              if (relevantAlarmChange && alarmCheckedTime.current !== draft.scheduledTime) {
                let granted = false;
                try {
                  granted = await enableNativeAlarm(!habit?.alarmEnabled && alarmCheckedTime.current === undefined);
                } catch { /* the habit itself remains editable */ }
                if (!granted) {
                  // Missing OS permission is not a user's decision to delete
                  // a restored ON preference. New unsuccessful ON stays OFF.
                  alarmPermissionDeferred = Boolean(habit?.alarmEnabled);
                  alarmEnabled = alarmPermissionDeferred;
                  alarmPermissionDenied = !alarmEnabled;
                }
              }
              if (!isCurrentEditorScope()) throw Error("계정이 변경되었어요.");
              await onSave({
                title: draft.title.trim(),
                icon: draft.icon,
                timeGroup: draft.timeGroup,
                ...(draft.anytime || habit?.anytime !== undefined ? {anytime: !!draft.anytime} : {}),
                repeatDays: draft.repeatDays,
                scheduledTime: draft.scheduledTime || undefined,
                alarmEnabled: nativeAlarmEditor ? alarmEnabled : draft.alarmEnabled,
              }, { alarmPermissionDenied, alarmPermissionDeferred, rule, widget, revision:initialWeekly?.id });
            } catch (error) {
              setAlarmNotice(error instanceof Error && error.message === "day_changed"
                ? "기록 날짜가 바뀌었어요. 습관을 다시 열어 주세요."
                : isCurrentEditorScope() ? "습관을 저장하지 못했어요. 다시 시도해 주세요."
                : "계정이 변경되었어요. 현재 계정에서 습관을 다시 열어 주세요.");
            } finally {
              alarmCheckingRef.current = false;
              setAlarmChecking(false);
            }
          })();
        }}
      >
        {!habit && (
          <fieldset className="template-field" aria-label="추천 템플릿">
            <div className="habit-editor-field-head">
              <span className="habit-editor-heading">추천 템플릿</span>
              <button
                type="button"
                className="habit-editor-more"
                ref={templateToggle}
                aria-expanded={moreTemplates}
                aria-controls="habit-editor-templates"
                onClick={() => setMoreTemplates((prev) => !prev)}
              >
                {moreTemplates ? "접기" : "더 많은 템플릿 보기"}
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </div>
            {moreTemplates && (
              <div role="group" aria-label="템플릿 분류" className="template-categories">
                {Object.keys(TEMPLATE_GROUPS).map((group) => (
                  <button type="button" key={group} aria-pressed={templateGroup === group}
                    aria-controls="habit-editor-templates" onClick={() => setTemplateGroup(group)}>
                    {group}
                  </button>
                ))}
              </div>
            )}
            <div className={"template-picker" + (moreTemplates ? " by-category" : "")} id="habit-editor-templates">
              {featuredTemplates.map((template) => (
                <button
                  type="button"
                  key={template.title}
                  aria-label={template.title + " 템플릿"}
                  aria-description={ruleLabel(template.rule ?? null, template.title)}
                  aria-pressed={
                    same(rule, template.rule ?? null) &&
                    draft.title === template.title &&
                    draft.icon === template.icon &&
                    !!draft.anytime === !!template.anytime && (draft.anytime || draft.timeGroup === template.timeGroup) &&
                    draft.scheduledTime === template.scheduledTime
                  }
                  onClick={() => templateChosen(template)}
                >
                  <span aria-hidden="true">{template.icon}</span>
                  <span>{template.title}
                    {moreTemplates && templateGroup !== "기본" && (
                      <small>{template.rule ? ruleLabel(template.rule, template.title) : template.anytime ? "매일 · 언제든" : "요일 지정 · " + template.scheduledTime}</small>
                    )}
                  </span>
                </button>
              ))}
            </div>
            {templateNotice && <p className="habit-editor-template-notice" role="status">{templateNotice}</p>}
          </fieldset>
        )}
        <label className="field habit-editor-name">
          습관 이름
          <input
            autoFocus={Boolean(habit)}
            required
            maxLength={80}
            placeholder="예: 하루 10분 책 읽기"
            value={draft.title}
            onChange={(e) => {
              setNameEdited(true);
              setTemplateNotice("");
              setDraft((prev) => ({ ...prev, title: e.target.value }));
            }}
          />
        </label>
        <fieldset className="habit-editor-icons" aria-label="습관 아이콘">
          <div className="habit-editor-field-head">
            <span className="habit-editor-heading">아이콘</span>
            <button
              type="button"
              className="habit-editor-more"
              ref={iconToggle}
              aria-expanded={moreIcons}
              aria-controls="habit-editor-icons"
              onClick={() => setMoreIcons((prev) => !prev)}
            >
              {moreIcons ? "접기" : "아이콘 더 보기"}
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="emoji-picker" id="habit-editor-icons">
            {visibleIcons.map((icon) => (
              <button
                type="button"
                key={icon}
                aria-label={icon + " 아이콘"}
                aria-pressed={draft.icon === icon}
                className={draft.icon === icon ? "selected" : ""}
                onClick={() => iconChosen(icon)}
              >
                {icon}
              </button>
            ))}
          </div>
        </fieldset>
        <section className="habit-editor-schedule" aria-label="실천 일정">
          <h3 className="habit-editor-schedule-title">
            <CalendarDays size={18} aria-hidden="true" /> 실천 일정
          </h3>
          <div className="habit-editor-schedule-grid">
            <fieldset className="habit-editor-time-group">
              <legend>시간대</legend>
              <div className="segmented">
                {(["anytime", "morning", "day", "night"] as const).map((group) => {
                  const Icon = group === "anytime" ? Sparkles : GROUPS[group].icon;
                  const selected = group === "anytime" ? !!draft.anytime : !draft.anytime && draft.timeGroup === group;
                  return (
                    <button type="button" key={group} className={selected ? "selected" : ""}
                      aria-pressed={selected} onClick={() => {
                        if (selected) { setPeriodChosen(true); return; }
                        setPeriodChosen(true);
                        setTimeEdited(false);
                        setDraft(prev => group === "anytime" ? {
                          ...prev, anytime:true, scheduledTime:prev.alarmEnabled ? prev.scheduledTime : undefined,
                        } : {
                          ...prev, anytime:false, timeGroup:group,
                          scheduledTime: timeForSelectedGroup(prev.scheduledTime, group),
                        });
                      }}>
                      <Icon size={15} aria-hidden="true" /> {group === "anytime" ? "언제든" : GROUPS[group].name}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            {habit && !draft.anytime && scheduledTimeField}
          </div>
          <fieldset className="wh-mode">
            <legend>반복 방식</legend>
            <div className="segmented">{(["daily","goal","limit"] as const).map((key,i)=>
              <button key={key} type="button" aria-pressed={mode===key} className={mode===key?"selected":""}
                onClick={()=>{
                  setMode(key);
                  if (!habit && !periodChosen && !timeEdited && key !== "daily")
                    setDraft(prev=>({...prev, anytime:true, scheduledTime:prev.alarmEnabled ? prev.scheduledTime : undefined}));
                }}>{["요일 지정","주간 목표","주간 제한"][i]}</button>)}</div>
            {rule && <>
              <div className="wh-step">
                <button type="button" aria-label="횟수 줄이기" disabled={rule.n<=min} onClick={()=>updateRule({n:rule.n-1})}>−</button>
                <label>주 <input aria-label="주간 횟수" type="number" min={min} max={max} value={Number.isFinite(rule.n)?rule.n:""}
                  onChange={e=>updateRule({n:e.target.valueAsNumber})}/>{ruleUnit(rule)} {mode==="goal"?"목표":rule.n===0?"":"이하"}</label>
                <button type="button" aria-label="횟수 늘리기" disabled={rule.n>=max} onClick={()=>updateRule({n:rule.n+1})}>+</button>
              </div>
              <label><input type="checkbox" checked={rule.once} onChange={e=>updateRule({once:e.target.checked})}/>하루 한 번만 인정</label>
              <small>{!validRule(rule) ? min+"~"+max+ruleUnit(rule)+" 범위로 설정해 주세요." : mode==="goal" ? "요일에 관계없이 목표를 채우면 이번 주는 완료예요." :
                activity ? activity + (rule.once ? "한 날만 기록해요." : "할 때마다 기록해요.") :
                "실제 횟수를 기록하고 다음 주에 직접 확인해요."}</small>
              {mode==="limit" && <>
                {weekStart(today)!==today && !habit && <small>첫 주에는 기록만 하고 다음 주부터 평가해요.</small>}
                <label><input type="checkbox" checked={widget} onChange={e=>setWidget(e.target.checked)}/>홈 위젯에 이 제한 습관 표시</label>
              </>}
            </>}
            {habit && ruleChanged && <small>{dateLabel(shift(weekStart(today),7))} 월요일 오전 5시부터 {ruleLabel(rule)} 적용</small>}
            {initialWeekly?.next && ruleChanged && <button type="button" className="text-button" onClick={()=>{
              const current=initialWeekly.rule;
              setMode(current?.mode??"daily");
              if(current) setTargets(prev=>({...prev,[current.mode]:current}));
            }}>변경 예약 취소</button>}
          </fieldset>
          {(!rule || (rule.mode==="goal" && nativeAlarmEditor && draft.alarmEnabled)) && <fieldset className="habit-editor-repeat">
            <legend>{rule?"알림 요일":"반복 요일"}</legend>
            <div className="segmented repeat-presets">
              {REPEAT_PRESETS.map(({ label, days }) => (
                <button
                  type="button"
                  key={label}
                  className={!customDays && matchesPreset(days) ? "selected" : ""}
                  aria-pressed={!customDays && matchesPreset(days)}
                  onClick={() => { setCustomDays(false); setDraft((prev) => ({ ...prev, repeatDays: [...days] })); }}
                >
                  {label}
                </button>
              ))}
              <button type="button" className={customDays ? "selected" : ""} aria-pressed={customDays}
                aria-expanded={customDays} onClick={()=>setCustomDays(true)}>직접 선택</button>
            </div>
            {customDays && <div className="repeat-weekdays" role="group" aria-label="반복할 요일">
              {WEEKDAYS.map((day, index) => (
                <button
                  type="button"
                  key={day}
                  className={selectedDays.includes(day) ? "selected" : ""}
                  aria-label={["월요일", "화요일", "수요일", "목요일", "금요일", "토요일", "일요일"][index]}
                  aria-pressed={selectedDays.includes(day)}
                  onClick={() => setDraft((prev) => {
                    const selected = prev.repeatDays ?? WEEKDAYS;
                    const next = selected.includes(day)
                      ? selected.filter((value) => value !== day)
                      : WEEKDAYS.filter((value) => selected.includes(value) || value === day);
                    return next.length ? { ...prev, repeatDays: next } : prev;
                  })}
                >
                  {["월", "화", "수", "목", "금", "토", "일"][index]}
                </button>
              ))}
            </div>}
          </fieldset>}
          {!habit && !draft.anytime && <div className="habit-editor-optional-time">{scheduledTimeField}</div>}
          {nativeAlarmEditor && (
            <div className="habit-editor-alarm-row">
              <div className="compact-setting-row">
                <span className="account-setting-heading">
                  <span>{mode==="limit"?"지난주 확인 알림":"이 습관 알림"}</span>
                  <small>{!draft.anytime && !draft.scheduledTime ? "예정 시간을 먼저 선택해 주세요" :
                    draft.alarmEnabled ? (nativeAlarmActive ? "설정한 시간에 알려드려요" : habit?.alarmEnabled
                      ? "저장된 알림 설정을 유지해요. 기기 권한을 확인해 주세요." : "저장할 때 알림 권한을 확인해요") :
                    "알림 없이 습관만 기록해요"}</small>
                </span>
                <button
                  type="button"
                  className="compact-setting-toggle"
                  role="switch"
                  aria-label="이 습관 알림"
                  aria-checked={Boolean(draft.alarmEnabled)}
                  disabled={alarmChecking || (!draft.anytime && !draft.scheduledTime && !draft.alarmEnabled)}
                  onClick={() => {
                    if (alarmCheckingRef.current) return;
                    setAlarmTouched(true);
                    if (draft.alarmEnabled) {
                      alarmCheckedTime.current = undefined;
                      setDraft((prev) => ({ ...prev, alarmEnabled: false, scheduledTime: prev.anytime ? undefined : prev.scheduledTime }));
                      setAlarmNotice("");
                      return;
                    }
                    alarmCheckingRef.current = true;
                    setAlarmChecking(true);
                    setAlarmNotice("");
                    void (async () => {
                      try {
                        const enabled = await enableNativeAlarm(true);
                        if (enabled && isCurrentEditorScope()) {
                          const reminderTime = draft.scheduledTime || "09:00";
                          alarmCheckedTime.current = reminderTime;
                          setDraft((prev) => ({ ...prev, alarmEnabled: true, scheduledTime:reminderTime }));
                        }
                        else setAlarmNotice("Android 알림 사용을 허용한 뒤 다시 켜주세요.");
                      } catch {
                        setAlarmNotice("알림을 활성화하지 못했습니다. 다시 시도해 주세요.");
                      } finally {
                        alarmCheckingRef.current = false;
                        setAlarmChecking(false);
                      }
                    })();
                  }}
                ><span className="compact-switch-track" aria-hidden="true"><span className="compact-switch-thumb" /></span></button>
              </div>
              {draft.anytime && draft.alarmEnabled && scheduledTimeField}
              {alarmNotice && <p className="account-note" role="status">{alarmNotice}</p>}
            </div>
          )}
        </section>
        {onDelete && (
          <button type="button" className="delete-button" disabled={alarmChecking} onClick={() => setConfirmDelete(true)}>
            <Trash2 size={16} /> 이 습관 삭제하기
          </button>
        )}
        <div className="habit-editor-footer">
          <button type="submit" className="primary full" disabled={alarmChecking || !draft.title.trim() || !!(rule && !validRule(rule))}>
            <Check size={18} />
            {alarmChecking ? "저장 중…" : habit ? "수정 완료" : "새 습관 추가하기"}
          </button>
          {habit && <button type="button" className="text-button full" onClick={requestClose}>취소</button>}
        </div>
      </form>
    </Modal>
  );
}

function HabitDetail({
  insights,
  habit,
  onEdit,
  onSave,
  onClose,
  fallbackFocusId,
  guardUnsaved = false,
  recordDayChanged = false,
}: {
  insights: HomeHistory;
  habit: Habit;
  recordDayChanged?: boolean;
  onEdit: () => void;
  onSave: (data: DailyRecordPatch) => void;
  onClose: () => void;
  fallbackFocusId: string;
  guardUnsaved?: boolean;
}) {
  const [periodChosen, setPeriodChosen] = useState(false);
  const [draft, setDraft] = useState<DailyRecordPatch>({
    rating: habit.rating,
    completed: habit.completed,
    memo: habit.memo,
  });
  const initialDraft = useRef(draft);
  const [pendingExit, setPendingExit] = useState<"close" | "edit" | null>(null);
  const requestClose = () => {
    const sheet=document.querySelector<HTMLButtonElement>("dialog[open] .rv-sheet[open] .modal-top button");
    if(sheet){sheet.click();return}
    if (guardUnsaved && hasUnsavedDailyRecord(initialDraft.current, draft)) {
      setPendingExit("close");
      return;
    }
    onClose();
  };
  return (
    <Modal title="오늘의 실천 기록" onClose={requestClose} fallbackFocusId={fallbackFocusId}>
      {pendingExit && <UnsavedChangesPrompt onContinue={() => setPendingExit(null)}
        onDiscard={pendingExit === "edit" ? onEdit : onClose} />}
      <div className="detail-heading">
        <span className={`habit-emoji ${habit.timeGroup}`}>{habit.icon}</span>
        <h3>{habit.title}</h3>
        <button type="button" className="text-button detail-edit" disabled={recordDayChanged}
          onClick={() => hasUnsavedDailyRecord(initialDraft.current, draft) ? setPendingExit("edit") : onEdit()}>
          <Pencil size={15} aria-hidden="true" /> 습관 수정
        </button>
      </div>
      {recordDayChanged && <p className="intro-subtitle" role="status">기록 날짜가 바뀌었어요. 이 화면을 닫고 오늘의 습관을 다시 열어 주세요.</p>}
      <HomeInsight {...insights} item={{...habit,weekly:false}}>
      <fieldset>
        <legend>어떤 순간이었나요?</legend>
        <div className="keyword-chips">
          {[
            "몰입도 100%",
            "피로 극복",
            "뿌듯함",
            "상쾌한 시작",
            "조금 지침",
          ].map((word) => {
            const selected = hasMemoKeyword(draft.memo, word);
            return (
              <button
                type="button"
                key={word}
                className={selected ? "selected" : ""}
                aria-pressed={selected}
                onClick={() => setDraft((prev) => ({
                  ...prev,
                  memo: toggleMemoKeyword(prev.memo, word),
                }))}
              >
                {selected ? "✓ " : "+ "}{word}
              </button>
            );
          })}
        </div>
      </fieldset>
      <label className="field">
        나에게 남기는 한 줄
        <textarea
          placeholder="오늘의 느낌을 가볍게 남겨보세요."
          rows={3}
          maxLength={500}
          value={draft.memo}
          onChange={(e) =>
            setDraft((prev) => ({ ...prev, memo: e.target.value }))
          }
        />
      </label>
      <button
        className="primary full"
        disabled={recordDayChanged}
        onClick={() => onSave({ rating: draft.rating, completed: true, memo: draft.memo })}
      >
        <Check size={17} />{habit.completed ? "기록 저장" : "실천 완료"}
      </button>
      {habit.completed && (
        <button
          type="button"
          className="text-button full habit-detail-undo"
          disabled={recordDayChanged}
          onClick={() => onSave({ completed: false, rating: 0, memo: draft.memo })}
        >
          오늘 실천 기록 취소
        </button>
      )}
      </HomeInsight>
    </Modal>
  );
}

/** Show the time group only when the active tab does not already provide that context. */
function HabitTimeMeta({
  habit,
  showTimeGroup,
}: {
  habit: Habit;
  showTimeGroup: boolean;
}) {
  if (habit.anytime) return <span className="time-badge">언제든</span>;
  return (
    <span className="time-badge">
      {habit.scheduledTime ? (
        <>
          <Clock3 size={12} aria-hidden="true" />
          <span>{habit.scheduledTime}</span>
        </>
      ) : (
        <span>자유롭게</span>
      )}
      {showTimeGroup && (
        <>
          <span className="time-divider" aria-hidden="true" />
          <span>{GROUPS[habit.timeGroup].name} 루틴</span>
        </>
      )}
    </span>
  );
}

function DailyCheck({ habit, onChange }: { habit: Habit; onChange: (keyboard: boolean, button: HTMLButtonElement) => void }) {
  const guard = useRef(0);
  return <button type="button" className="daily-check" data-home-record={habit.id} aria-pressed={habit.completed}
    aria-label={habit.title + (habit.completed ? " 실천 취소" : " 실천하기")}
    onClick={(event) => {
      if (event.detail > 1 || (event.detail && performance.now() < guard.current)) return;
      guard.current = performance.now() + 350;
      onChange(event.detail === 0, event.currentTarget);
    }}>
    <span aria-hidden="true">{habit.completed && <Check size={16} strokeWidth={2.7} />}</span>
    <CheckSparkles />
  </button>;
}

function HabitCard({
  habit, showTimeGroup, compact = false, onCheck, onOpen, isSample,
}: {
  habit: Habit;
  showTimeGroup: boolean;
  compact?: boolean;
  isSample?: boolean;
  onCheck: (keyboard: boolean, button: HTMLButtonElement) => void;
  onOpen: () => void;
}) {
  const check = <DailyCheck habit={habit} onChange={onCheck} />;
  return (
    <article data-habit-id={habit.id}
      className={(compact ? "compact-habit-card" : "habit-card") + (habit.completed ? " is-completed" : "")}>
      <button type="button" className={compact ? "compact-habit-row" : "card-content"}
        aria-label={habit.title + (isSample ? ", 예시 습관" : "") +
          (habit.completed ? ", 실천 완료" : ", 미기록") + ", 기록 상세 열기"}
        onClick={onOpen}>
        <span className={(compact ? "compact-habit-emoji " : "habit-emoji ") + habit.timeGroup} aria-hidden="true">{habit.icon}</span>
        {compact ? (
          <>
            <span className="compact-habit-title" title={habit.title}>{habit.title}</span>
            {isSample && <span className="habit-sample-badge compact-sample-badge">예시</span>}
          </>
        ) : (
          <div className="habit-copy">
            <h3>{habit.title}</h3>
            {isSample && <span className="habit-sample-badge">예시</span>}
            {habit.memo && <p>{habit.memo}</p>}
            <span className="card-meta-row">
              <HabitTimeMeta habit={habit} showTimeGroup={showTimeGroup} />
            </span>
          </div>
        )}
      </button>
      {compact ? check : <div className="card-check">{check}</div>}
    </article>
  );
}

function useHomeFold(scope:string, section:string) {
  const key="home-fold:"+scope+":"+section;
  const [value,update]=useState({key:"",folded:false});
  useEffect(()=>{
    try { update({key,folded:localStorage.getItem(key)==="1"}); }
    catch { update({key,folded:false}); }
  },[key]);
  const change=useCallback((folded:boolean)=>{
    update({key,folded});
    try {localStorage.setItem(key,folded?"1":"0");} catch {}
  },[key]);
  return [value.key===key && value.folded,change] as const;
}

function MonthlyMatrix({
  scope, onRecap, browse, returned,
  month,
  book,
  source,
  expanded,
  onExpand,
  filter,
  onFilter,
  onMonthChange,
  today,
  history,
  onDate,
  timelineIds,
  onHabitTimeline,
  onTimelinePicker,
}: {
  scope:string; returned:CalendarReturn|null; browse:Browse; onRecap:(period:string)=>void;
  source: RecapSource | null;
  filter: CalendarChoice | null;
  onFilter: (value: CalendarChoice | null) => void;
  expanded: boolean;
  onExpand: (open: boolean) => void;
  month: Date;
  book: WeeklyBook;
  onMonthChange: (date: Date) => void;
  today: string;
  history: History;
  onDate: (key: string) => void;
  timelineIds: ReadonlySet<string>;
  onHabitTimeline: (id: string) => void;
  onTimelinePicker: () => void;
}) {
  const year = month.getFullYear(),
    index = month.getMonth();
  const count = new Date(year, index + 1, 0).getDate(),
    offset = (new Date(year, index, 1).getDay() + 6) % 7;
  const keyMonth = dateKey(new Date(year, index, 1)).slice(0, 7);
  const stats = useMemo(
    () => calendarSummary(history, book, keyMonth, today),
    [history, book, keyMonth, today],
  );
  const [picking, setPicking] = useState(false);
  const choices = useMemo(() => {
    const items = new Map<string, CalendarChoice>(stats.rows);
    if (filter) items.set(choiceKey(filter), filter);
    for (const h of history[today] ?? []) {
      if (!book.daily(h.id, today))
        items.set("daily:" + h.id, { id: h.id, title: h.title, icon: h.icon, kind: "daily" });
    }
    for (const id of book.definitions.keys()) {
      const d = book.definition(id, today);
      if (!d?.rule || d.archived) continue;
      const { title, icon } = d.settings;
      items.set(d.rule.mode + ":" + id, { id, title, icon, kind: d.rule.mode });
    }
    return [...items.values()];
  }, [stats, history, today, book, filter]);
  const row = filter ? stats.rows.get(choiceKey(filter)) : undefined;
  const weekly = filter && filter.kind !== "daily";
  const rule = weekly
    ? book.definition(filter.id, keyMonth === today.slice(0, 7) ? today : keyMonth + "-" + count)?.rule
    : null;
  const percent = filter ? rate(row?.count ?? 0, row?.planned ?? 0) : stats.percent;
  const [currentYear, currentMonth] = today.split("-").map(Number);
  const earlier = keyMonth < today.slice(0, 7);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swipedAt = useRef(-Infinity);
  function move(delta: number) {
    if (delta < 0 || earlier) onMonthChange(new Date(year, index + delta, 1));
  }
  return (
    <>
      <section aria-label="실천 달력" className="panel matrix-panel expanded cal-v2">
        <div className="calendar-heading">
          <div className="cal-month">
            <button aria-label="이전 달" onClick={() => move(-1)}>
              <ChevronLeft size={17} />
            </button>
            <h3 aria-live="polite">
              {year}년 <strong>{index + 1}월</strong>
            </h3>
            <button aria-label="다음 달" disabled={!earlier} onClick={() => move(1)}>
              <ChevronRight size={17} />
            </button>
          </div>
          <div className={filter ? "cal-chip selected" : "cal-chip"}>
            <button
              id="cal-filter"
              title={filter?.title}
              aria-label={"습관 선택, " + (filter?.title ?? "전체 습관")}
              aria-haspopup="dialog"
              onClick={() => setPicking(true)}
            >
              <span>{filter ? filter.icon + " " + filter.title : "전체 습관"}</span>
              {!filter && <ChevronDown size={14} />}
            </button>
            {filter && (
              <button
                aria-label="습관 필터 해제"
                onClick={() => {
                  onFilter(null);
                  document.getElementById("cal-filter")?.focus();
                }}
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>
        {picking && (
          <Modal title="습관 선택" onClose={() => setPicking(false)}>
            <button className="rec-stats" onClick={()=>{
              onFilter(null);
              onExpand(true);
              setPicking(false);
              requestAnimationFrame(()=>document.getElementById("cal-stats")?.focus());
            }}><ChartNoAxesColumn size={17}/>습관별 통계</button>
            <CalendarFilter
              value={filter}
              choices={choices}
              stats={stats}
              select={(c) => {
                onFilter(c);
                setPicking(false);
              }}
            />
          </Modal>
        )}
        {earlier && (
          <button
            className="cal-return"
            onClick={() => onMonthChange(new Date(currentYear, currentMonth - 1, 1))}
          >
            이번 달로
          </button>
        )}
        <div className="calendar-grid weekday">
          {["월", "화", "수", "목", "금", "토", "일"].map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div
          className="calendar-grid days"
          onTouchStart={(e) => {
            const t = e.touches[0];
            swipe.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null;
          }}
          onTouchCancel={() => {
            swipe.current = null;
          }}
          onTouchEnd={(e) => {
            const from = swipe.current,
              t = e.changedTouches[0];
            swipe.current = null;
            if (!from || !t) return;
            const dx = t.clientX - from.x;
            if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(t.clientY - from.y)) {
              swipedAt.current = performance.now();
              move(dx > 0 ? -1 : 1);
            }
          }}
        >
          {Array.from({ length: offset }, (_, i) => (
            <span key={`empty-${i}`} />
          ))}
          {Array.from({ length: count }, (_, i) => {
            const key = dateKey(new Date(year, index, i + 1));
            const entries = history[key]?.filter((h) => !book.daily(h.id, key));
            const light = dailyStarlight(key > today ? undefined : entries, key);
            const weeklyDay = !filter && stats.goalDays.has(key);
            const marked = row?.days.has(key);
            const tier = filter ? (marked ? 5 : 0) : light.tier;
            const description =
              key > today
                ? "미래 날짜"
                : filter
                  ? filter.title +
                    ", " +
                    (marked ? (filter.kind === "limit" ? "제한 행동 기록" : "실천") : "실천 기록 없음")
                  : light.state === "unrecorded"
                    ? weeklyDay
                      ? "일일 기록 없음"
                      : "기록 없음"
                    : light.state === "rest"
                      ? "예정된 습관 없음"
                      : `${light.completedCount}/${light.scheduledCount} 실천, 하루 별빛 ${Number(light.percent.toFixed(1))}%`;
            return (
              <button
                key={key}
                aria-current={key === today ? "date" : undefined}
                disabled={key > today}
                aria-label={`${index + 1}월 ${i + 1}일${key === today ? " 오늘" : ""}, ${description}${weeklyDay ? ", 주간 실천 기록" : ""}`}
                className={`day-tile tier-${tier} ${marked && filter?.kind === "limit" ? "cal-limited" : ""} ${key === today ? "today" : ""}`}
                onClick={(event) => {
                  if (!event.detail || performance.now() - swipedAt.current > 300) onDate(key);
                }}
              >
                {i + 1}
                {weeklyDay && (
                  <span className="wh-dot" aria-hidden="true">
                    ✦
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {filter ? (
          <div className="matrix-legend">
            <span>{filter.kind === "limit" ? "● 기록한 날" : "● 실천한 날"}</span>
            <span>
              {weekly
                ? (rule?.mode === filter.kind
                    ? ruleLabel(rule).split(" · ")[0]
                    : filter.kind === "limit"
                      ? "주간 제한"
                      : "주간 목표") +
                  " · " +
                  (index + 1) +
                  "월 " +
                  (row?.count ?? 0) +
                  "회"
                : "일일 습관"}
            </span>
          </div>
        ) : (
          <div className="matrix-legend" aria-label="일일 습관 달성률과 주간 목표 실천">
            <span>일일 달성률</span>
            <div>
              {[0, 1, 2, 3, 4, 5].map((tier) => (
                <span key={tier} className={`tier-${tier}`} />
              ))}
            </div>
            <span>
              <b className="gold">✦</b> 주간 목표 실천
            </span>
          </div>
        )}
        {weekly ? (
          <CalendarWeeks book={book} filter={filter} month={keyMonth} today={today} onDate={onDate} />
        ) : (
          <div className="calendar-summary">
            <div>
              <span>실천한 날</span>
              <b>
                {filter ? (row?.days.size ?? 0) : stats.days}
                <small>일</small>
              </b>
            </div>
            <div>
              <span>{filter ? "예정된 날" : "총 실천"}</span>
              <b>
                {filter ? (row?.planned ?? 0) : stats.total}
                <small>{filter?.kind === "daily" ? "일" : "회"}</small>
              </b>
            </div>
            <div>
              <span>{filter ? "달성률" : "일일 습관 달성률"}</span>
              <b>{percent === null ? "—" : percent + "%"}</b>
            </div>
          </div>
        )}
      </section>
      {filter && (
        <button
          className="cal-record"
          id={"monthly-footprint-habit-" + filter.id}
          disabled={!timelineIds.has(filter.id)}
          onClick={() => onHabitTimeline(filter.id)}
        >
          <span>
            {filter.icon} {filter.title} 기록
          </span>
          <small>{timelineIds.has(filter.id) ? "날짜별 보기 ›" : "기록 없음"}</small>
        </button>
      )}
      {!filter && source && today && keyMonth <= today.slice(0,7) && (
        <RecapEntries returned={returned} browse={browse} scope={scope} source={source} stats={stats} history={history}
          book={book} today={today} month={keyMonth} onOpen={onRecap}/>
      )}
      {!filter && expanded && (
        <details
          className="panel cal-recap"
          open={expanded}
          onToggle={(e) => onExpand(e.currentTarget.open)}
        >
          <summary id="cal-stats">
            <ChartNoAxesColumn size={19} className="gold" aria-hidden="true" />
            습관별 통계
            <ChevronRight size={16} aria-hidden="true" />
          </summary>
            <CalendarFootprint
              month={keyMonth}
              today={today}
              stats={stats}
              book={book}
              timelineIds={timelineIds}
              onHabitTimeline={onHabitTimeline}
              onTimelinePicker={onTimelinePicker}
              onFilter={(c) => {
                onFilter(c);
                window.scrollTo(0, 0);
              }}
            />
        </details>
      )}
    </>
  );
}

export default function Byeolharu({ nativeUpdates, nativeReminders, nativeShare, nativeSave, nativeBackupExport, nativeAuthReturn, nativeReminderNavigation, nativeHabitNavigation }: {
  nativeUpdates?: NativeUpdateControls;
  nativeReminders?: NativeReminderControls;
  nativeShare?: (png: Blob, filename: string) => Promise<void>;
  nativeSave?: NativeStarlightSave;
  nativeBackupExport?: (content: string) => Promise<void>;
  nativeAuthReturn?: number;
  nativeReminderNavigation?: { tab: TimeGroup; serial: number } | null;
  nativeHabitNavigation?: HabitReminderNavigation | null;
} = {}) {
  const app = useHabitApp(initialHabits, nativeBackupExport);
  const habits = app.snapshot?.habits ?? [];
  const history = app.snapshot?.history ?? {};
  const ready = !!app.snapshot;
  const startup = startupLoadingView({
    snapshot: app.snapshot, member: !!app.user, status: app.status, error: app.error,
    errorSource: app.errorSource, online: app.online, syncPhase: app.syncPhase, startupPhase: app.startupPhase,
  });
  const routineReady = startup.kind === "ready";
  const setHabits = app.setHabits;
  const onAccountSnapshot = nativeReminders?.onSnapshot;
  useEffect(() => {
    onAccountSnapshot?.(app.snapshot, app.user?.id ?? null);
  }, [onAccountSnapshot, app.user?.id, app.snapshot]);
  const [accountOpen, setAccountOpen] = useState(false);
  const [accountPage, setAccountPage] = useState<AccountPage>("home");
  const handledAuthReturn = useRef(0);
  useEffect(() => {
    if (!ready || !nativeAuthReturn || nativeAuthReturn <= handledAuthReturn.current) return;
    handledAuthReturn.current = nativeAuthReturn;
    // A navigation-only link never signs in or switches existing accounts.
    if (!app.user) {
      setAccountPage("login");
      setAccountOpen(true);
    }
  }, [nativeAuthReturn, ready, app.user]);
  useEffect(() => {
    if (!app.user && (accountPage === "security" || accountPage === "withdraw")) setAccountPage("home");
  }, [app.user, accountPage]);
  const [constellationPage, setConstellationPage] = useState<"growth" | "collections" | "share" | null>(null);
  const constellationOpen = constellationPage !== null;
  const [reviewOrigin,setReviewOrigin]=useState<"overview"|"notice"|"calendar"|"daily">("calendar");
  const reflectionScroll=useRef(0);
  const [inspection,setInspection]=useState<Item>();
  const scope = app.user?.id ?? "guest";
  const [pinList,setPinList]=useState<{scope:string;ids:string[]}>({scope:"",ids:[]});
  const pins=pinList.scope===scope?pinList.ids:[];
  useEffect(()=>{
    try {
      const ids=JSON.parse(localStorage.getItem("review-pins:"+scope)??"[]");
      if(Array.isArray(ids))setPinList({scope,ids:ids.filter(id=>typeof id==="string")});
    }catch{}
  },[scope]);
  function pin(id:string){
    const ids=pins.includes(id)?pins.filter(v=>v!==id):[id,...pins];
    setPinList({scope,ids});
    showToast(pins.includes(id)?"상단 고정을 해제했어요.":"상단에 고정했어요.");
    try{localStorage.setItem("review-pins:"+scope,JSON.stringify(ids))}catch{}
  }
  const [reflectionOpen, setReflectionOpen] = useState(false);
  const [timelineNav, setTimelineNav] = useState<{
    scope: string; originMonth: string; originControl: string; originScroll: number;
    habitId: string | null; pickerOpen: boolean;
  } | null>(null);
  const timelineReturn = useRef<{ control: string; scroll: number } | null>(null);
  const [celebration, setCelebration] = useState<{ stage: number; scope: string; day: string; collectionId: string } | null>(null);
  const firstPracticeSeen = useRef(new Set<string>());
  const [sampleCleanupOpen, setSampleCleanupOpen] = useState(false);
  const [sampleCleanupBusy, setSampleCleanupBusy] = useState(false);
  const celebrationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [themeMode, setThemeMode] = useState<ThemePreference>("system");
  const [systemDark, setSystemDark] = useState(false);
  const [themePreferenceLoaded, setThemePreferenceLoaded] = useState(false);
  const theme = resolveTheme(themeMode, systemDark);
  const [compactView, setCompactView] = useState(false);
  const [compactPreferenceLoaded, setCompactPreferenceLoaded] = useState(false);
  // Alternate two identical CSS animations to restart on rapid completions.
  const [completedGroupNudge, setCompletedGroupNudge] = useState<0 | 1 | 2>(0);
  const completedGroupNudgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const completedGroupBaseline = useRef<{ key: string; count: number; ready: boolean } | null>(null);
  const compactFocusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const normalFocusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [now, setNow] = useState<Date | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("all");
  // Resolve once per loaded identity, unless the user has navigated manually.
  const startupTabResolved = useRef<string | null>(null);
  const tabChosenManually = useRef(false);
  const [recapNav,setRecapNav]=useState<{owner:string;periods:string[];scroll:number;vault?:ArchiveView}|null>(null);
  const [foldDaily,setFoldDaily]=useHomeFold(scope,"daily");
  const [foldWeek,setFoldWeek]=useHomeFold(scope,"weekly");
  // Explicit daily destinations must reveal the list. Back keeps the previous pane and fold.
  const openDailyHome = useCallback((tab: "all" | TimeGroup = "all") => {
    tabChosenManually.current = true;
    setReflectionOpen(false);
    setTimelineNav(null);
    setRecapNav(null);

    setFoldDaily(false);
    setActiveTab(tab);
  }, [setFoldDaily]);
  const handledReminderNavigation = useRef(0);
  useEffect(() => {
    if (!ready || !nativeReminderNavigation ||
        nativeReminderNavigation.serial <= handledReminderNavigation.current) return;
    handledReminderNavigation.current = nativeReminderNavigation.serial;
    openDailyHome(nativeReminderNavigation.tab);
    setAccountOpen(false);
    setConstellationPage(null);
  }, [ready, nativeReminderNavigation, openDailyHome]);
  const [calendarSelection,setCalendarSelection]=useState<{owner:string;choice:CalendarChoice}|null>(null);
  const [returned,setReturned]=useState<CalendarReturn|null>(null);
  const [reportOpen,setReportOpen]=useState(false);
  const [archiveSearch,setArchiveSearch]=useState({owner:"",period:"",query:""});
  const [calendarHelp,setCalendarHelp]=useState(false);
  const [month, setMonth] = useState(new Date(2026, 10, 1));
  const [initialTemplate, setInitialTemplate] = useState<HabitTemplate>();
  const [editing, setEditingState] = useState<Habit | "new" | null>(null);
  const editorDay = useRef("");
  const setEditing = (value: Habit | "new" | null, template?: HabitTemplate) => {
    setInitialTemplate(template);
    if (value) editorDay.current = app.snapshot?.day ?? "";
    setEditingState(value);
  };
  const [detailId, setDetailId] = useState<string | null>(null);
  const [nativeDetailOrigin, setNativeDetailOrigin] = useState<{ scope: string; day: string } | null>(null);
  const handledHabitNavigation = useRef(0);
  const [pastDate, setPastDate] = useState<string | null>(null);
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [storageWarning, setStorageWarning] = useState(false);
  const [completionOverrides, setCompletionOverrides] = useState<
    Map<string, { rating: number; completed: boolean; scope: string; day: string }>
  >(new Map());
  const completionOverridesRef = useRef(completionOverrides);
  const [heldCompletion, setHeldCompletion] = useState<Map<string, boolean>>(
    new Map(),
  );
  const heldCompletionRef = useRef(heldCompletion);
  const completionWrites = useRef(new Map<string, Promise<void>>());
  const reorderTimers = useRef(
    new Map<string, ReturnType<typeof setTimeout>>(),
  );
  const recapCache=useMemo(()=>new RecapCache(),[scope,app.snapshot?.state]);
  const activeScope = useRef(scope);
  activeScope.current = scope;
  const editorScope = useRef(scope);
  useEffect(() => {
    if (editorScope.current !== scope) {
      // An old account's unsaved alarm draft cannot be reused by the next account.
      editorScope.current = scope;
      setEditingState(null);
    }
  }, [scope]);
  const hasCelebratedFirstPractice = (actionScope: string) => {
    if (firstPracticeSeen.current.has(actionScope)) return true;
    try {
      return localStorage.getItem(FIRST_PRACTICE_SEEN_KEY + actionScope) === "1";
    } catch {
      return false;
    }
  };
  const { show: showToast, feedback, dismissUndo } = useHomeNotice(scope + ":" + app.snapshot?.day);
  // Restore a rating on a same-day recheck without counting an unchecked record.
  const uncheckedRatings = useMemo(() => new Map<string, number>(), [scope, app.snapshot?.day]);

  useEffect(() => {
    const date = new Date();
    try {
      setThemeMode(parseThemePreference(
        localStorage.getItem(THEME_PREFERENCE_KEY),
        localStorage.getItem("byeolharu_v2_theme") ??
          localStorage.getItem("byeolharu_v1_theme"),
      ));
    } catch {
      // Display preferences must never block the habit database.
    }
    const appearance = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(appearance.matches);
    const onAppearanceChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    appearance.addEventListener("change", onAppearanceChange);
    setThemePreferenceLoaded(true);
    try {
      setCompactView(localStorage.getItem("byeolharu_compact_view_v1") === "1");
    } catch {
      // A display preference is optional; do not flag a record-storage error.
    }
    setCompactPreferenceLoaded(true);
    setNow(date);
    const clock = setInterval(() => setNow(new Date()), 1000);
    const install = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", install);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production")
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    return () => {
      clearInterval(clock);
      window.removeEventListener("beforeinstallprompt", install);
      appearance.removeEventListener("change", onAppearanceChange);
      if (celebrationTimer.current) clearTimeout(celebrationTimer.current);
      if (compactFocusTimer.current) clearTimeout(compactFocusTimer.current);
      if (normalFocusTimer.current) clearTimeout(normalFocusTimer.current);
      if (completedGroupNudgeTimer.current) clearTimeout(completedGroupNudgeTimer.current);
      for (const timer of reorderTimers.current.values()) clearTimeout(timer);
      reorderTimers.current.clear();
    };
  }, []);

  useLayoutEffect(() => {
    if (themePreferenceLoaded) document.documentElement.dataset.byeolharuTheme = theme;
  }, [themePreferenceLoaded, theme]);

  useEffect(() => {
    if (!themePreferenceLoaded) return;
    const themeColor = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]',
    );
    themeColor?.setAttribute("content", theme === "light" ? "#F7F6F2" : "#0C111B");
    try {
      localStorage.setItem(THEME_PREFERENCE_KEY, themeMode);
    } catch {
      // Device display settings are optional and independent of habit data.
    }
  }, [theme, themeMode, themePreferenceLoaded]);

  useEffect(() => {
    if (!compactPreferenceLoaded) return;
    try {
      localStorage.setItem("byeolharu_compact_view_v1", compactView ? "1" : "0");
    } catch {
      // Display settings do not affect the existing record repository.
    }
  }, [compactView, compactPreferenceLoaded]);


  // Keep the current-day rollover for scheduled habits and history.
  // In-app reminder notifications are intentionally deferred until a
  // reliable, background-capable notification channel is available.
  useEffect(() => {
    if (!ready || !now) return;
    const actualDay = recordDayKey(
      now,
      app.user ? app.snapshot?.state.timezone : undefined,
    );
    if (actualDay !== app.snapshot?.day) {
      void app.ensureDay().catch(() => setStorageWarning(true));
    }
  }, [ready, now, app.user, app.snapshot?.day, app.snapshot?.state.timezone]);

  const showStageCelebration = (stage: number, actionScope: string, actionDay: string, collectionId: string) => {
    if (activeScope.current !== actionScope) return;
    setCelebration({ stage, scope: actionScope, day: actionDay, collectionId });
    if (celebrationTimer.current) clearTimeout(celebrationTimer.current);
    celebrationTimer.current = setTimeout(() => setCelebration(null), 3600);
  };

  // Transient UI acknowledgement only; an existing completed history never replays it.
  const markFirstPractice = (actionScope: string) => {
    if (activeScope.current !== actionScope || hasCelebratedFirstPractice(actionScope)) return;
    // Set only after a successful persisted completion; a later undo/retry must
    // not celebrate again, even when the current completed entry is removed.
    firstPracticeSeen.current.add(actionScope);
    try {
      localStorage.setItem(FIRST_PRACTICE_SEEN_KEY + actionScope, "1");
    } catch {
      // The in-memory gate still prevents duplicates this session.
    }
    return true;
  };

  const toggleCompletion = (id: string, button: HTMLButtonElement) => {
    const habit = habits.find((item) => item.id === id);
    const day = app.snapshot?.day;
    if (!habit || !day) return;
    const previous = completionOverridesRef.current.get(id);
    const pending = previous?.scope === scope && previous.day === day ? previous : habit;
    const completed = !pending.completed;
    // Keep scores from older versions intact across an undo/recheck.
    if (!completed) uncheckedRatings.set(id, pending.rating);
    const rating = completed ? (uncheckedRatings.get(id) ?? pending.rating) : 0;
    if (!completed) {
      setCelebration(null);
    }
    const earnedStage = app.snapshot && earnedStageFromCompletion(
      app.snapshot, visibleHabits,
      applyDailyRecord(habit, { rating, completed, memo: habit.memo }),
    );
    const firstCompletion = app.snapshot && !hasCelebratedFirstPractice(scope) &&
      canCelebrateFirstPractice(app.snapshot, !!app.user, habit, completed);
    const override = { rating, completed, scope, day };
    const nextOverrides = new Map(completionOverridesRef.current);
    nextOverrides.set(id, override);
    completionOverridesRef.current = nextOverrides;
    setCompletionOverrides(nextOverrides);

    if (!heldCompletionRef.current.has(id)) {
      const nextHeld = new Map(heldCompletionRef.current);
      nextHeld.set(id, habit.completed);
      heldCompletionRef.current = nextHeld;
      setHeldCompletion(nextHeld);
    }
    const priorTimer = reorderTimers.current.get(id);
    if (priorTimer) clearTimeout(priorTimer);
    reorderTimers.current.set(
      id,
      setTimeout(() => {
        const nextHeld = new Map(heldCompletionRef.current);
        nextHeld.delete(id);
        heldCompletionRef.current = nextHeld;
        setHeldCompletion(nextHeld);
        reorderTimers.current.delete(id);
      }, COMPLETION_HOLD_MS),
    );

    const previousWrite = completionWrites.current.get(id) ?? Promise.resolve();
    const write = previousWrite
      .catch(() => {})
      .then(async () => {
        if (activeScope.current !== scope) return;
        await setHabits((prev) =>
          prev.map((item) =>
            item.id === id
              ? applyDailyRecord(item, {
                  rating,
                  completed,
                  memo: item.memo,
                })
              : item,
          ),
        );
        // A failed or superseded write must leave the rating available for retry.
        if (completed && completionOverridesRef.current.get(id) === override) uncheckedRatings.delete(id);
        if (completionOverridesRef.current.get(id) === override) {
          const first = firstCompletion && markFirstPractice(scope);
          showToast(first ? FIRST_PRACTICE_MESSAGE : habit.title + (completed ? " 완료" : " 실천 취소"), async () => {
            if (completionOverridesRef.current.has(id)) throw Error("stale_record");
            await setHabits((prev) => prev.map((item) => {
              if (item.id !== id) return item;
              if (item.completed !== completed || item.rating !== rating) throw Error("stale_record");
              return applyDailyRecord(item, {
                completed: pending.completed, rating: pending.rating, memo: item.memo,
              });
            }));
            if (pending.completed) uncheckedRatings.delete(id);
            else uncheckedRatings.set(id, rating);
            setCelebration(null);
          }, id);
        }
        if (completed && completionOverridesRef.current.get(id) === override) playCheckSparkles(button);
        if (earnedStage && completionOverridesRef.current.get(id) === override) {
          showStageCelebration(earnedStage, scope, day, collection.id);
        } else if (completed && completionOverridesRef.current.get(id) === override) {
          pulse.current?.();
        }
      });
    completionWrites.current.set(id, write);
    void write
      .catch(() => {})
      .finally(() => {
        if (completionWrites.current.get(id) !== write) return;
        completionWrites.current.delete(id);
        if (completionOverridesRef.current.get(id) !== override) return;
        const next = new Map(completionOverridesRef.current);
        next.delete(id);
        completionOverridesRef.current = next;
        setCompletionOverrides(next);
      });
  };
  const handleSave = async (data: HabitSettingsPatch, meta?: { alarmPermissionDenied: boolean; alarmPermissionDeferred?: boolean; rule: Rule | null; widget: boolean; revision?: string }) => {
    // The permission choice may leave the app for Android Settings. Never
    // write an old editor draft into an account that changed in the meantime.
    if (scope !== activeScope.current) throw Error("계정이 변경되었어요.");
    if (editorDay.current !== recordDayKey(new Date(), app.user ? app.snapshot?.state.timezone : undefined))
      throw Error("day_changed");
    if (meta && editing && (meta.rule || (editing !== "new" && meta.revision))) {
      const id = editing==="new" ? uid() : editing.id;
      const fromDaily = editing!=="new" && habits.some(h=>h.id===id);
      await app.saveWeekly({ type:"save", settings:{id,...data,widget:meta.widget}, rule:meta.rule,
        revision:meta.revision, fromDaily });

      tabChosenManually.current=true;
      if(inspection)exitReview();
      else if(!reflectionOpen){setFoldWeek(false);setActiveTab("all");}
      showToast(meta.alarmPermissionDenied ? "습관을 저장했어요. 알림은 꺼져 있어요." : "습관을 저장했어요.");
    } else if (editing === "new") {
      const newHabit: Habit = {
        id: uid(),
        title: data.title,
        icon: data.icon,
        timeGroup: data.timeGroup,
        anytime: data.anytime,
        repeatDays: data.repeatDays,
        scheduledTime: data.scheduledTime,
        alarmEnabled: data.alarmEnabled,
        completed: false,
        rating: 0,
        memo: "",
      };
      await setHabits((prev) => [...prev, newHabit]);
      // Preserve the existing return-to-All behavior. Explain rest days rather
      // than implying the newly created habit will appear in today's list.
      tabChosenManually.current = true;
      setFoldDaily(false);setActiveTab("all");
      const scheduledToday = app.snapshot?.day
        ? isScheduled(newHabit, app.snapshot.day)
        : true;
      showToast(meta?.alarmPermissionDenied
        ? "✦ 습관은 저장했어요. 알림 권한이 없어 알림은 꺼졌어요."
        : scheduledToday
          ? `${newHabit.title} 추가 완료`
          : `${newHabit.title} 추가 완료! 선택한 반복 요일에 표시돼요.`);
    } else if (editing) {
      const id = editing.id;
      await setHabits((prev) =>
        prev.map((h) => (h.id === id ? applyHabitSettings(h, data) : h)),
      );
      showToast(meta?.alarmPermissionDenied
        ? "✦ 습관은 수정했어요. 알림 권한이 없어 알림은 꺼졌어요."
        : meta?.alarmPermissionDeferred ? "✦ 습관은 수정했어요. 기존 알림 설정은 유지했어요."
        : "✦ 습관이 수정되었습니다!");
    }
    setEditing(null);
  };
  const handleDelete = async () => {
    if (!editing || editing === "new") return;
    if (editorDay.current !== recordDayKey(new Date(), app.user ? app.snapshot?.state.timezone : undefined)) {
      showToast("기록 날짜가 바뀌었어요. 습관을 다시 열어주세요.");
      return;
    }
    const id = editing.id;
    if (book.definition(id,today)?.rule || book.definition(id,today)?.next) await app.saveWeekly({type:"archive",habit:id});
    else await setHabits((prev) => prev.filter((h) => String(h.id) !== String(id)));
    setEditing(null);
    if(reflectionOpen)exitReview();
    showToast("습관이 삭제되었습니다.");
  };
  const today = app.snapshot?.day ?? "";
  const book = useMemo(()=>new WeeklyBook(app.snapshot?.state ?? {entities:{}}),[app.snapshot]);
  const calendarFilter=calendarSelection?.owner===scope ? calendarSelection.choice:null;
  function setCalendarFilter(c:CalendarChoice|null) {
    setCalendarSelection(c?{owner:scope,choice:{id:c.id,title:c.title,icon:c.icon,kind:c.kind}}:null);
  }
  // Keep a selection supplied by the home review while entering the calendar.
  useEffect(() => { setCalendarSelection(null); }, [scope]);
  useEffect(() => {
    if (activeTab !== "matrix") setCalendarSelection(null);
  }, [activeTab]);
  useEffect(()=>{setReportOpen(false);setCalendarHelp(false);setPastDate(null);},[scope,activeTab,month.getTime()]);
  const weeks = today ? book.weeks(weekStart(today),today) : [];
  const welcome=useWeekWelcome(book,today,scope);
  const weeklyOnly = !habits.length && weeks.length>0;
  const [visited, setVisited] = useState(false);
  const homeOrigin = useRef<{tab:Tab; scroll:number}>({tab:"all",scroll:0});
  useEffect(()=>{
    try { setVisited(localStorage.getItem("review-seen:"+scope)==="1"); } catch { setVisited(false); }
  },[scope]);
  const goalStats = summarizeGoals(weeks);
  const [reviewHelp,setReviewHelp]=useState(false);
  const lastReview=useRef<{owner:string;tab:ReviewTab} | null>(null);
  function selectReview(tab:ReviewTab) {
    lastReview.current={owner:scope,tab};
    setInspection(undefined);setReflectionOpen(tab==="습관");
    setReviewOrigin("calendar");
    setRecapNav(tab==="보관함"?{owner:scope,periods:[],scroll:0,vault:{
      annual:openAnnual(scope,[]), year:previousMonth(today).slice(0,4),scroll:0}}:null);
    window.scrollTo(0,0);
    requestAnimationFrame(()=>document.querySelector<HTMLElement>(".review-nav [aria-selected=true]")?.focus({preventScroll:true}));
  }
  function enterReview() {
    tabChosenManually.current=true;
    homeOrigin.current={tab:activeTab,scroll:window.scrollY};
    setVisited(true);
    try { localStorage.setItem("review-seen:"+scope,"1"); } catch {}
    setActiveTab("matrix");
    selectReview("습관");
  }
  function exitReview() {
    setInspection(undefined);setReflectionOpen(false);setTimelineNav(null);setRecapNav(null);
    setActiveTab(homeOrigin.current.tab);
    requestAnimationFrame(()=>{
      if(inspection?.weekly) returnWeeklyFocus.current?.(inspection.id);
      else document.getElementById(reviewOrigin==="notice"?"tab-"+homeOrigin.current.tab:"home-review")?.focus({preventScroll:true});
      window.scrollTo(0,homeOrigin.current.scroll);
    });
  }
  const [weeklyPage,setWeeklyPage]=useState<WeeklyPage|null>(null);
  useEffect(() => {
    if (editing || detailId || weeklyPage || activeTab === "matrix") dismissUndo();
  }, [editing, detailId, weeklyPage, activeTab, dismissUndo]);
  const dirtyWeekly = useRef(false);
  const returnWeeklyFocus = useRef<((habit: string) => void) | null>(null);
  const guardWeekly = useCallback((dirty:boolean)=>{dirtyWeekly.current=dirty;},[]);
  const openWeekly = (page:WeeklyPage|null) => {
    if (dirtyWeekly.current && !window.confirm("저장하지 않은 기록을 닫을까요?")) return;
    dirtyWeekly.current=false;
    setWeeklyPage(page);
  };
  useEffect(()=>{setWeeklyPage(null);dirtyWeekly.current=false;},[today,scope]);
  // Detach the previous callback at a day/account boundary, even for late saves.
  const pulse = useMemo(() => createRef<() => void>(), [scope, today]);
  const saveWeeklyRecord = async (cmd: WeeklyCommand) => {
    await app.saveWeekly(cmd);
    if ((cmd.type !== "add" && cmd.type !== "edit") || cmd.day !== today || (cmd.type === "add" && cmd.restore)) return;
    const week = book.week(cmd.habit, weekStart(today), today);
    if (!week || week.rule.mode !== "goal" || week.status === "achieved") return;
    const delta = cmd.type === "add" ? 1 : cmd.count - (book.daily(cmd.habit, today)?.count ?? 0);
    if (delta > 0 && (week.rule.once || week.count + delta >= week.rule.n)) pulse.current?.();
  };
  const weeklyActions={book,today,open:openWeekly,save:saveWeeklyRecord};
  const showReflection=(source:typeof reviewOrigin)=>{
    reflectionScroll.current=window.scrollY;
    welcome.mark();openWeekly(null);setReviewOrigin(source);setInspection(undefined);setReflectionOpen(true);
    homeOrigin.current={tab:activeTab,scroll:window.scrollY};
    setActiveTab("matrix");
    requestAnimationFrame(()=>{window.scrollTo(0,0);document.getElementById("weekly-reflection-back")?.focus({preventScroll:true});});
  };
  const toWeek = () => {
    setFoldWeek(false);
    tabChosenManually.current=true;
    setActiveTab("all");
    requestAnimationFrame(()=>document.getElementById("weekly-habits")?.scrollIntoView({block:"center"}));
  };
  const recordTimezone = app.user ? app.snapshot?.state.timezone : undefined;
  const closingDay = Boolean(now && today && recordDayKey(now, recordTimezone) === today &&
    calendarDayKey(now, recordTimezone) !== today);
  const lastRecordMonth = useRef<string | null>(null);
  useEffect(() => {
    if (!today) return;
    const recordMonth = today.slice(0, 7);
    const previous = lastRecordMonth.current;
    if (previous === recordMonth) return;
    lastRecordMonth.current = recordMonth;
    const [year, monthNumber] = recordMonth.split("-").map(Number);
    setMonth(current => !previous || calendarDayKey(current).slice(0, 7) === previous
      ? new Date(year, monthNumber - 1, 1) : current);
  }, [today]);
  const openDetail = (id:string,weekly=false) => {
    if(!weekly){
      setNativeDetailOrigin({scope,day:today});
      setDetailId(id);
      return;
    }
    const h=book.definition(id,today)?.settings;
    if(!h)return;
    homeOrigin.current={tab:activeTab,scroll:window.scrollY};
    tabChosenManually.current=true;
    setInspection({id,title:h.title,icon:h.icon,weekly});
    setReviewOrigin("calendar");
    setActiveTab("matrix");setReflectionOpen(true);
    window.scrollTo(0,0);
    requestAnimationFrame(()=>document.getElementById("weekly-reflection-back")?.focus({preventScroll:true}));
  };
  const firstUse = useMemo(() => app.snapshot
    ? getFirstUseState(app.snapshot, !!app.user) : null,
    [app.snapshot, app.user]);
  // IDs come from the original local-demo migration, never from title
  // matching. User-created habits and member records must remain untouched.
  const sampleHabits = !app.user
    ? habits.filter((habit) => firstUse?.sampleIds.has(habit.id))
    : [];
  const handleClearSampleHabits = async () => {
    if (sampleCleanupBusy || app.user || !app.snapshot || !sampleHabits.length) return;
    const sampleIds = new Set(sampleHabits.map((habit) => habit.id));
    const actionScope = scope;
    setSampleCleanupBusy(true);
    try {
      await setHabits((previous) => previous.filter((habit) => !sampleIds.has(habit.id)));
      if (activeScope.current !== actionScope) return;
      tabChosenManually.current = true;
      setActiveTab("all");
      setSampleCleanupOpen(false);
      showToast(`예시 습관 ${sampleIds.size}개를 정리했어요.`);
    } catch {
      showToast("예시 정리에 실패했어요. 다시 시도해 주세요.");
    } finally {
      setSampleCleanupBusy(false);
    }
  };
  const visibleHabits = useMemo(() => habits.map((habit) => {
    const override = completionOverrides.get(habit.id);
    return override?.scope === scope && override.day === today
      ? { ...habit, rating: override.rating, completed: override.completed }
      : habit;
  }), [habits, completionOverrides, scope, today]);
  const scheduledHabits = today
    ? visibleHabits.filter((h) => isScheduled(h, today))
    : [];
  const restingHabits = today
    ? visibleHabits.filter((h) => !isScheduled(h, today))
    : [];
  const filteredRestingHabits = restingHabits.filter(
    (habit) => visibleInRoutine(habit, activeTab),
  );
  // Keep the existing routine view but distinguish "no registered habits"
  // from a genuine rest day and from an empty time-of-day tab.
  const isRestDay = ready && habits.length > 0 && scheduledHabits.length === 0;
  const emptyRoutineTitle = !ready
    ? "오늘의 루틴을 준비하고 있어요"
    : !habits.length
      ? "아직 등록된 습관이 없어요"
      : isRestDay
        ? "오늘은 루틴 쉬는 날이에요"
        : "이 시간대에 예정된 습관이 없어요";
  const emptyRoutineDescription = isRestDay
    ? "등록한 습관은 선택한 반복 요일에 다시 나타나요."
    : "가볍게 시작할 수 있는 작은 약속을 만들어보세요.";
  // Keep the routine cards/seed examples unchanged. Actual statistical
  // surfaces share a read-only observation view of the current scope.
  const allHistory = useMemo(() => actualPracticeHistory({
    ...history,
    ...(today ? { [today]: visibleHabits } : {}),
  }, app.snapshot?.state), [history, today, visibleHabits, app.snapshot?.state]);
  // The timeline reads committed snapshots, not optimistic completion overrides.
  const timelineHabits = useMemo(() => {
    if (activeTab !== "matrix" || !routineReady || !app.snapshot) return [];
    const snapshot = app.snapshot;
    return buildHabitTimelines(actualPracticeHistory({
      ...snapshot.history, [snapshot.day]: snapshot.habits,
    }, snapshot.state), snapshot.habits, snapshot.day,book);
  }, [activeTab, routineReady, app.snapshot,book]);
  const timelineIds = useMemo(() => new Set(timelineHabits.map(habit => habit.id)), [timelineHabits]);
  const period=recapNav?.owner===scope && activeTab==="matrix" && routineReady
    ? recapNav.periods.at(-1) : undefined;
  const recap=period && closedPeriod(period,today)?period:null;
  useEffect(()=>{if(activeTab!=="matrix")setRecapNav(null);setReturned(null)},[scope,activeTab]);
  const vault=recapNav?.owner===scope && activeTab==="matrix" && routineReady ? recapNav.vault : undefined;
  const browse:Browse=(view)=>{
    setRecapNav({owner:scope,periods:[],scroll:recapNav?.scroll??window.scrollY,vault:view});
    if(!vault){
      // Reaching the archive completes the one-time prompt. Preserve the fold on return.
      setReturned(previous => previous?.hintUntil ? {...previous,hintUntil:0} : previous);
      window.scrollTo(0,0);
      requestAnimationFrame(()=>document.getElementById("rec-back")?.focus());
    }
  };
  const openRecap=(next:string)=>{
    if(!closedPeriod(next,today))return;
    const stack=recapNav?.owner===scope?recapNav.periods:[];
    const prior=next.length===4?stack.indexOf(next):-1;
    setRecapNav({owner:scope,vault:vault&&!stack.length?{...vault,scroll:window.scrollY}:vault,periods:prior<0?[...stack,next]:stack.slice(0,prior+1),
      scroll:recapNav?.scroll??window.scrollY});
    window.scrollTo(0,0);
    requestAnimationFrame(()=>document.getElementById("rec-back")?.focus());
  };
  const backRecap=()=>{
    if(!recapNav)return;
    const periods=recapNav.periods.slice(0,-1);
    const toList=!!(recap&&vault&&!periods.length);
    const direct=!periods.length&&!vault&&dateKey(month).slice(0,7)===today.slice(0,7);
    if(direct)setReturned(calendarReturn(scope,today));
    setRecapNav(periods.length||toList?{...recapNav,periods}:null);
    requestAnimationFrame(()=>{
      const target=document.getElementById(periods.length?"rec-back":"rec-"+recap);
      (target??document.getElementById(toList?"rec-back":"rec-browse"))?.focus({preventScroll:true});
      window.scrollTo(0,periods.length?0:toList?vault!.scroll:recapNav.scroll);
      if(direct)document.getElementById("rec-browse")?.scrollIntoView({block:"nearest"});
    });
  };
  const timeline = timelineNav?.scope === scope && activeTab === "matrix" && routineReady ? timelineNav : null;
  const timelineOpen = timeline?.habitId != null;
  const openTimeline = (habitId: string | null = null) => {
    setTimelineNav({
      scope, originMonth: recap??dateKey(month).slice(0, 7),
      originControl: habitId ? `monthly-footprint-habit-${habitId}` : "monthly-footprint-timeline",
      originScroll: window.scrollY, habitId, pickerOpen: !habitId,
    });
  };
  const closeTimeline = () => {
    if (!timeline) return;
    timelineReturn.current = { control: timeline.originControl, scroll: timeline.originScroll };
    const [year, monthNumber] = timeline.originMonth.split("-").map(Number);
    if(!recap)setMonth(new Date(year, monthNumber - 1, 1));
    setTimelineNav(null);
  };
  const closeTimelinePicker = () => {
    if (!timeline) return;
    setTimelineNav(timeline.habitId ? { ...timeline, pickerOpen: false } : null);
  };
  const selectTimelineHabit = (id: string) => {
    if (!timeline || !timelineIds.has(id)) return;
    setTimelineNav({ ...timeline, habitId: id, pickerOpen: false });
  };
  useLayoutEffect(() => {
    if (timelineOpen) {
      window.scrollTo(0, 0);
      document.getElementById("habit-timeline-back")?.focus({ preventScroll: true });
    } else if (timelineReturn.current) {
      const { control, scroll } = timelineReturn.current;
      timelineReturn.current = null;
      const origin = document.getElementById(control) ?? document.getElementById("monthly-footprint-timeline") ?? document.getElementById("tab-matrix");
      origin?.focus({ preventScroll: true });
      window.scrollTo(0, scroll);
    }
  }, [timelineOpen, timeline?.habitId]);
  useEffect(() => { setTimelineNav(null); timelineReturn.current = null; }, [scope]);
  const actualToday = allHistory[today] ?? [];
  const summary = stats(actualToday, today);
  const actualScheduledCount = today
    ? actualToday.filter((habit) => isScheduled(habit, today)).length
    : 0;
  const growth = useMemo(() => app.snapshot
    ? calculateConstellationGrowth(app.snapshot)
    : { totalPoints: 0, totalCompletedHabits: 0, days: [] },
    [app.snapshot]);
  const collectionGrowth = useMemo(() => app.snapshot
    ? allocateCollectionGrowth(app.snapshot, growth)
    : { selectedId: DEFAULT_COLLECTION.id, todayOwner: DEFAULT_COLLECTION.id, pointsByCollection: {} as Record<string, number>, totalPoints: 0 },
    [app.snapshot, growth]);
  const ownedEarnedIds = app.snapshot?.state.collectionOwnedIds ?? [];
  const collectionCatalog = collectionAccess(ownedEarnedIds);
  const collection = resolveCollection(collectionGrowth.selectedId, collectionCatalog.owned);
  const growthPoints = collectionGrowth.pointsByCollection[collection.id] ?? 0;
  // Collection acquisition progress uses only committed practice, not an
  // optimistic check that may fail to save.
  const committedTotalPoints = growth.totalPoints;
  const savedMilestone = useMemo(() => app.snapshot ? storedCollectionPeak(app.snapshot.state) : 0, [app.snapshot]);
  const pendingMilestone = committedTotalPoints < COLLECTION_FIRST_CHOICE_POINTS ? 0 :
    COLLECTION_FIRST_CHOICE_POINTS + Math.floor((committedTotalPoints - COLLECTION_FIRST_CHOICE_POINTS) / COLLECTION_CHOICE_INTERVAL) * COLLECTION_CHOICE_INTERVAL;
  // Only observe committed data, including a newly hydrated multi-device
  // snapshot. A failed write does not promise a permanent acquisition.
  const observedMilestone = useRef("");
  useEffect(() => {
    if (!routineReady || pendingMilestone <= savedMilestone) { observedMilestone.current = ""; return; }
    const key = `${scope}:${today}:${pendingMilestone}`;
    if (observedMilestone.current === key) return;
    observedMilestone.current = key;
    void app.observeCollectionMilestone().catch(() => { observedMilestone.current = ""; });
  }, [routineReady, pendingMilestone, savedMilestone, scope, today, app.observeCollectionMilestone]);
  const lockedTodayOwner = app.snapshot ? lockedCollectionId(app.snapshot.state, app.snapshot.day) ??
    (growth.days.find(day => day.day === app.snapshot?.day && day.points > 0) ? collectionGrowth.todayOwner : "") : "";
  const returnFromReview=()=>{
    exitReview();
    if((reviewOrigin==="overview"||reviewOrigin==="daily")&&weeks.length)openWeekly({type:"overview"});
  };
  const reviewNav = (active:ReviewTab) => <ReviewNav active={active} select={selectReview} back={active==="보관함"&&lastReview.current?.tab!=="보관함"?backRecap:active==="습관"?returnFromReview:exitReview}
    backLabel={active==="보관함"&&lastReview.current?.tab!=="보관함"?"달력으로 돌아가기":
      active==="습관"&&(reviewOrigin==="overview"||reviewOrigin==="daily")&&weeks.length?"이번 주 현황으로 돌아가기":undefined}
    help={()=>active==="달력"?setCalendarHelp(true):setReviewHelp(true)}
    fresh={!!today && [previousMonth(today),lastYear(today)].some(p=>closedPeriod(p,today)&&!seen(seenKey(scope,p))&&growth.days.some(d=>d.day.startsWith(p)&&d.points>0))}/>;
  const firstCollectionPending = useMemo(() => !!app.snapshot && needsFirstCollectionChoice(app.snapshot, !!app.user), [app.snapshot, app.user]);
  const firstCollectionOpen = routineReady && firstCollectionPending && !accountOpen && !constellationOpen &&
    !editing && !detailId && !reflectionOpen && !pastDate && !sampleCleanupOpen;

  const displayHour = now ? zonedParts(now, recordTimezone).hour : null;
  // A newly signed-in member may publish an empty, unhydrated local snapshot
  // before the initial cloud pull. Wait for hydrated member data so that
  // both the actual routines and the account timezone decide the first tab.
  // The cloud pull sets hydrated before ensureDay seeds today\'s entries.
  // Re-resolve for a new identity or record date only if the user has not navigated manually.
  useEffect(() => {
    if (!now || !app.snapshot || tabChosenManually.current) return;
    if (!startupDataReady(!!app.user, app.snapshot)) return;
    const identity = (app.user?.id ?? "guest") + ":" + app.snapshot.day;
    if (startupTabResolved.current === identity) return;
    startupTabResolved.current = identity;
    setActiveTab(initialRoutineTab(
      now,
      scheduledHabits,
      app.user ? app.snapshot.state.timezone : undefined,
    ));
  }, [now, app.snapshot, app.user, scheduledHabits]);
  const registerWidgetPractice = nativeReminders?.registerWidgetPractice;
  useEffect(() => {
    return registerWidgetPractice?.((command, deadline, background) => {
      // The home-screen widget is a separate entry point. A read-only
      // screen left behind in a stopped WebView must not block local practice.
      // Pending edits/checks/import remain protected even when hidden.
      const visible = !background;
      if (editing || detailId || sampleCleanupOpen || app.busy || completionOverrides.size ||
          (visible && (accountOpen || constellationOpen || pastDate || document.querySelector("dialog[open]"))))
        return Promise.resolve("not-ready");
      return app.applyWidgetPractice(command, deadline, onAccountSnapshot);
    });
  }, [registerWidgetPractice, app.applyWidgetPractice, onAccountSnapshot, editing, detailId, accountOpen, constellationOpen,
    pastDate, sampleCleanupOpen, app.busy, completionOverrides]);
  // Native taps are navigation-only. Resolve against the actual hydrated
  // account/day, never the notification payload or a stale guest placeholder.
  useEffect(() => {
    if (!nativeHabitNavigation || nativeHabitNavigation.serial <= handledHabitNavigation.current) return;
    const result = resolveHabitReminder(nativeHabitNavigation, {
      snapshot: app.snapshot,
      memberId: app.user?.id ?? null,
      habits: visibleHabits,
      now: new Date(),
      blocked: Boolean(editing || detailId || accountOpen || constellationOpen ||
        pastDate || sampleCleanupOpen || app.busy || document.querySelector("dialog[open]")),
    });
    if (result.kind === "wait") return;
    handledHabitNavigation.current = nativeHabitNavigation.serial;
    if (result.kind !== "open") {
      const target = nativeHabitNavigation;
      if (app.snapshot && target.scope===(app.user ? "member:"+app.user.id : "guest") && target.day===today &&
          recordDayKey(new Date(),recordTimezone)===today && !editing && !detailId && !weeklyPage &&
          !accountOpen && !constellationOpen && !pastDate && !sampleCleanupOpen && !app.busy &&
          !document.querySelector("dialog[open]") &&
          weeklyAlarms(app.snapshot).some(alarm=>alarm.id===target.habitId && alarm.eligibleDays.includes(today))) {
        setWeeklyPage(target.habitId.startsWith(WEEKLY_CLOSE) ? {type:"confirm"} : {type:"detail",habit:target.habitId,date:today});
      }
      return;
    }
    openDailyHome(result.habit.anytime ? "all" : result.habit.timeGroup);
    setNativeDetailOrigin({ scope, day: today });
    setDetailId(result.habit.id);
  }, [nativeHabitNavigation, openDailyHome, app.snapshot, app.user, visibleHabits, editing,
    detailId, accountOpen, constellationOpen, pastDate, sampleCleanupOpen,
    app.busy, scope, today]);

  const nativeDetailValid = !nativeDetailOrigin || nativeDetailOrigin.scope === scope;
  const detailDayChanged = Boolean(nativeDetailOrigin && (
    nativeDetailOrigin.day !== today ||
    (now && nativeDetailOrigin.day !== recordDayKey(now, recordTimezone))
  ));
  useEffect(() => {
    if (!nativeDetailValid) {
      setDetailId(null);
      setNativeDetailOrigin(null);
    }
  }, [nativeDetailValid]);
  const detail = nativeDetailValid ? visibleHabits.find((h) => h.id === detailId) : undefined;
  // Keep the app update notice off account/login screens,
  // an editor, an active record action, or a pending native navigation tap.
  const homeIdle = Boolean(
    app.snapshot && startupDataReady(!!app.user, app.snapshot) &&
    !editing && !detailId && !accountOpen && !constellationOpen && !firstCollectionOpen && !reflectionOpen &&
    !pastDate && !sampleCleanupOpen && !celebration && !feedback &&
    !completionOverrides.size && activeTab !== "matrix" &&
    (!nativeAuthReturn || nativeAuthReturn <= handledAuthReturn.current) &&
    (!nativeHabitNavigation || nativeHabitNavigation.serial <= handledHabitNavigation.current) &&
    (!nativeReminderNavigation || nativeReminderNavigation.serial <= handledReminderNavigation.current));
  // Only visual order changes. Keep the held-completion period (900ms),
  // then sort each group by scheduled HH:mm; unscheduled routines come last.
  const filtered = prioritize(sortHabitsForDisplay(
    scheduledHabits.filter(h => visibleInRoutine(h, activeTab)),
    (habit) => heldCompletion.get(habit.id) ?? habit.completed,
  ),pins);
  const compactPending = filtered.filter(
    (habit) => !(heldCompletion.get(habit.id) ?? habit.completed),
  );
  const compactCompleted = filtered.filter(
    (habit) => heldCompletion.get(habit.id) ?? habit.completed,
  );
  // Emphasize only a rise in the rendered completed-group count.
  // Isolate the baseline by date, account, tab and display mode so initial
  // hydration, reloads and navigation never look like new achievements.
  const completedGroupKey = `${scope}:${today}:${activeTab}:${compactView ? "compact" : "normal"}`;
  const completionDataReady = ready && (!app.user || app.snapshot?.state.hydrated === true);
  useEffect(() => {
    const previous = completedGroupBaseline.current;
    completedGroupBaseline.current = {
      key: completedGroupKey,
      count: compactCompleted.length,
      ready: completionDataReady,
    };
    if (completedGroupNudgeTimer.current) {
      clearTimeout(completedGroupNudgeTimer.current);
      completedGroupNudgeTimer.current = null;
    }
    if (previous?.key !== completedGroupKey ||
        !previous.ready || !completionDataReady ||
        compactCompleted.length <= previous.count || activeTab === "matrix") {
      setCompletedGroupNudge(0);
      return;
    }

    // Toggling between two distinct animation names makes each additional
    // completion restart the CSS animation, even when React batches updates.
    // Do not reset to 0 first: React could batch 0 -> 1 back into the old 1.
    setCompletedGroupNudge((current) => current === 1 ? 2 : 1);
    completedGroupNudgeTimer.current = setTimeout(() => {
      setCompletedGroupNudge(0);
      completedGroupNudgeTimer.current = null;
    }, 1100);
  }, [completedGroupKey, completionDataReady, compactCompleted.length, activeTab]);
  // Completion feedback is scoped to the selected tab, not the entire day.
  // A finished time tab may still have scheduled habits in other periods today.
  const isTimeRoutine = activeTab !== "all" && activeTab !== "anytime" && activeTab !== "matrix";
  const hasPeriodHabits = isTimeRoutine && filtered.some(h => !h.anytime);
  const showRoutineCompletion = hasPeriodHabits && !compactPending.some(h => !h.anytime);
  const doneHere = showRoutineCompletion || ((activeTab === "all" || activeTab === "anytime") && filtered.length > 0 && !compactPending.length);
  const otherPendingCount = doneHere && completionDataReady
    ? countOtherPendingHabits(activeTab, scheduledHabits,
        (habit) => heldCompletion.get(habit.id) ?? habit.completed)
    : 0;
  const firstHabitChoices = ready && !habits.length && !weeks.length ? (
    <div className="first-habit-choices">
      <small id="first-habit-guide">하나를 골라 내 일정에 맞게 바꿔 보세요.</small>
      <div role="group" aria-label="첫 습관 추천" aria-describedby="first-habit-guide">
        {QUICK_TEMPLATES.map(template => (
          <button type="button" key={template.title} onClick={()=>setEditing("new",template)}>
            <span aria-hidden="true">{template.icon}</span>{template.title}
          </button>
        ))}
      </div>
      <button type="button" className="text-button" onClick={()=>setEditing("new")}>
        <Plus size={16} />직접 추가하기
      </button>
    </div>
  ) : null;
  const completionFeedback = (
    <div className="routine-completion-card">
      <Check size={22} aria-hidden="true" />
      <p className="routine-completion-label">
        {activeTab === "anytime" ? "언제든 습관을 모두 마쳤어요" : isTimeRoutine ? `${GROUPS[activeTab].name} 루틴을 모두 마쳤어요` : "오늘의 실천을 모두 마쳤어요 ✨"}
      </p>
      {otherPendingCount > 0 && (
        <button
          type="button"
          className="routine-completion-link"
          onClick={() => {
            tabChosenManually.current = true;
            document.getElementById("tab-all")?.focus();
            setActiveTab("all");
          }}
        >
          <span>다른 시간대에 예정된 습관 {otherPendingCount}개</span>
          <span className="routine-completion-action">전체 보기 <ChevronRight size={16} aria-hidden="true" /></span>
        </button>
      )}
    </div>
  );
  // The reflection belongs to one local day and one account scope only.
  useEffect(() => {
    setInspection(undefined);setReflectionOpen(false);
  }, [today, scope]);

  // Only after this time group is clear, gently surface earlier pending habits.
  // The active account's day and timezone are already reflected in scheduledHabits/displayHour.
  const earlierPendingCount = completionDataReady && !compactPending.some(h=>!h.anytime) && displayHour !== null
    ? countEarlierPendingHabits(activeTab, scheduledHabits, displayHour,
        (habit) => heldCompletion.get(habit.id) ?? habit.completed)
    : 0;
  let streak = 0;
  if (now) {
    const day = new Date(`${today}T12:00:00`);
    if (!summary.completed && !book.growth(today).goals.size) day.setDate(day.getDate() - 1);
    for (let i = 0; i < 3660; i++) {
      if (
        !book.growth(dateKey(day)).goals.size && !allHistory[dateKey(day)]?.some(
          (h) => h.completed && isScheduled(h, dateKey(day)),
        )
      )
        break;
      streak++;
      day.setDate(day.getDate() - 1);
    }
  }
  // Do not let a preview cross a date/account boundary.
  useEffect(() => {
    setConstellationPage(page => page === null ? null : "growth");
  }, [today, scope]);

  const renderCard = (habit: Habit) => (
    <HabitCard
      key={habit.id}
      habit={habit}
      showTimeGroup={activeTab === "all" || activeTab !== habit.timeGroup}
      isSample={firstUse?.sampleIds.has(habit.id)}
      onCheck={(fromKeyboard, button) => {
        const id = habit.id;
        toggleCompletion(id, button);
        if (normalFocusTimer.current) clearTimeout(normalFocusTimer.current);
        const movesGroup = (heldCompletion.get(id) ?? habit.completed) !== !habit.completed;
        if (fromKeyboard && movesGroup) {
          // Transfer focus before completed cards move to the collapsed group.
          normalFocusTimer.current = setTimeout(() => {
            const activeCard = document.activeElement?.closest(".habit-card");
            if (activeCard?.getAttribute("data-habit-id") !== id) {
              normalFocusTimer.current = null;
              return;
            }
            const next = Array.from(document.querySelectorAll<HTMLElement>(
              ".normal-pending-list .habit-card .card-check button",
            )).find((button) =>
              button.closest(".habit-card")?.getAttribute("data-habit-id") !== id,
            );
            // The selected tab survives after the final pending card moves.
            const fallback = habit.completed
              ? document.getElementById("tab-" + activeTab)
              : (document.querySelector<HTMLButtonElement>(".normal-done-toggle:not(.wh-done-toggle)")
                ?? document.getElementById("tab-" + activeTab));
            (next ?? fallback)?.focus();
            normalFocusTimer.current = null;
          }, COMPLETION_HOLD_MS - 100);
        }
      }}
      onOpen={() => openDetail(habit.id)}
    />
  );
  const renderCompactCard = (habit: Habit) => (
    <HabitCard compact
      key={habit.id}
      habit={habit}
      showTimeGroup={activeTab === "all" || activeTab !== habit.timeGroup}
      isSample={firstUse?.sampleIds.has(habit.id)}
      onCheck={(fromKeyboard, button) => {
        toggleCompletion(habit.id, button);
        if (compactFocusTimer.current) clearTimeout(compactFocusTimer.current);
        if (fromKeyboard) {
          // Preserve keyboard navigation before the existing 900ms completion
          // reordering can unmount the focused button.
          compactFocusTimer.current = setTimeout(() => {
            const rows = Array.from(document.querySelectorAll<HTMLButtonElement>(".compact-habit-row"));
            const next = rows.find((row) =>
              row.closest(".compact-habit-group") &&
              row.closest("[data-habit-id]")?.getAttribute("data-habit-id") !== habit.id,
            );
            // Keep focus on a control that survives the move.
            const fallback = document.getElementById("tab-" + activeTab);
            (next ?? fallback)?.focus();
            compactFocusTimer.current = null;
          }, COMPLETION_HOLD_MS - 100);
        }
      }}
      onOpen={() => openDetail(habit.id)}
    />
  );

  const completedGroup = compactCompleted.length > 0 && (
    <CompletedGroup key={completedGroupKey} kind="daily" compact={compactView}
      items={compactCompleted} renderItem={compactView ? renderCompactCard : renderCard}
      nudge={completedGroupNudge} />
  );

  return (
    <div className={`byeolharu ${theme} ${compactView ? "compact-view" : ""} ${reflectionOpen || (activeTab==="matrix"&&!vault&&!recap&&!timeline) ? "reflection-layout" : ""} ${timelineOpen ? "timeline-layout" : ""} ${routineReady ? "" : "is-startup-loading"}`}
      data-launch-surface={startup.kind === "loading" ? "preparing" : "presentable"}>
      <a href="#main" className="skip-link">
        본문으로 건너뛰기
      </a>
      {startup.kind !== "ready" ? (
        <main id="main">
          <StarlightLoading
            key={scope}
            view={startup}
            onRetry={() => { void app.sync(); }}
            onLogin={() => { setAccountPage("login"); setAccountOpen(true); }}
            onRecords={() => { setAccountPage("records"); setAccountOpen(true); }}
            onAccount={() => { setAccountPage("home"); setAccountOpen(true); }}
          />
        </main>
      ) : (
      <>
      <header className="site-header">
        <div className="header-inner">
          <a href="/" className="brand" aria-label="별하루 홈">
            <span className="brand-symbol">
              <Sparkles size={25} strokeWidth={1.8} />
            </span>
            <span>
              별하루<small>BYEOLHARU</small>
            </span>
          </a>
          {today && <time className="home-date" dateTime={today}>
            {new Date(today + "T12:00:00Z").toLocaleDateString("ko-KR", {
              timeZone: "UTC", month: "long", day: "numeric", weekday: "long",
            })}
          </time>}
          <nav className="desktop-nav" aria-label="주 메뉴">
            <button
              className={activeTab !== "matrix" ? "active" : ""}
              onClick={() => openDailyHome()}
            >
              <Sun size={16} />
              오늘의 습관
            </button>
            <button
              className={activeTab === "matrix" ? "active" : ""}
              onClick={()=>{if(activeTab!=="matrix")enterReview()}}
            >
              <LayoutGrid size={16} />
              돌아보기
            </button>
          </nav>
          <div className="header-actions">
            <span className="saved-label">
              <span className={storageWarning ? "warning-dot" : "saved-dot"} />
              {storageWarning ? "저장 확인 필요" : app.status}
            </span>
            <button
              className="icon-button"
              aria-label={
                theme === "light" ? "다크 모드로 전환" : "라이트 모드로 전환"
              }
              disabled={!themePreferenceLoaded}
              onClick={() => setThemeMode(theme === "light" ? "dark" : "light")}
            >
              {theme === "light" ? <Moon size={19} /> : <Sun size={19} />}
            </button>
            <span className="header-divider" />
            <button
              className="avatar"
              aria-label="계정 및 데이터 관리"
              onClick={() => setAccountOpen(true)}
            >
              나
            </button>
          </div>
        </div>
      </header>
      <main id="main" className={`main-container ${reflectionOpen ? "reflection-main" : ""} ${timelineOpen || recap || vault ? "timeline-main" : ""}`}>
        {app.online && app.syncPhase && !reflectionOpen && activeTab !== "matrix" && !storageWarning && app.errorSource !== "storage" && (
          <StarlightSyncProgress phase={app.syncPhase} />
        )}
        {nativeUpdates?.notice && homeIdle && !app.busy && !storageWarning && (
          <AppUpdateNotice update={nativeUpdates} />
        )}
        {timelineOpen && timeline ? (
          <HabitTimelineView
            key={timeline.habitId}
            habit={timelineHabits.find(habit => habit.id === timeline.habitId)}
            originMonth={timeline.originMonth} fromRecap={!!recap}
            onBack={closeTimeline}
            onPick={() => setTimelineNav({ ...timeline, pickerOpen: true })}
          />
        ) : recap && app.snapshot ? (
          <RecapPage cache={recapCache} key={scope+":"+recap} period={recap} scope={scope}
            today={today} history={allHistory} book={book}
            source={{state:app.snapshot.state,growth,nativeSave,nativeShare,online:app.online}}
            searchState={{query:archiveSearch.owner===scope&&archiveSearch.period===recap?archiveSearch.query:"",
              set:query=>setArchiveSearch({owner:scope,period:recap,query})}}
            restoreDetails={!!timelineReturn.current}
            onBack={backRecap} onOpen={openRecap} timelineIds={timelineIds}
            onHabitTimeline={openTimeline} onTimelinePicker={()=>openTimeline()}
            onFilter={choice=>{
              const [y,m]=recap.split("-").map(Number);
              setRecapNav(null);setReportOpen(false);setCalendarFilter(choice);
              setMonth(new Date(y,m-1,1));window.scrollTo(0,0);
            }}/>
        ) : vault && app.snapshot ? (
          <RecapArchive navigation={reviewNav("보관함")} view={vault} change={browse} back={lastReview.current?.tab==="보관함"?exitReview:backRecap} onOpen={openRecap}
            scope={scope} today={today} history={allHistory} book={book} source={{state:app.snapshot.state,growth}}/>
        ) : reflectionOpen && app.snapshot && today ? (
          <HabitReview comparison={reviewOrigin==="overview"||reviewOrigin==="notice"} key={scope+today} nav={reviewNav("습관")} book={book} history={allHistory}
            habits={visibleHabits} initial={inspection} pins={pins} pin={pin}
            context={{state:app.snapshot.state,member:!!app.user,today,points:collectionGrowth.pointsByCollection,save:saveWeeklyRecord,correct:app.correctDaily}}
            confirm={()=>{welcome.mark();openWeekly({type:"confirm"})}}
            calendar={(item,date)=>{
              selectReview("달력");
              setCalendarFilter({...item,kind:item.weekly?book.definition(item.id,date)?.rule?.mode??"goal":"daily"});
              const [year,month]=date.split("-").map(Number);
              setMonth(new Date(year,month-1,1));
            }}
            settings={item=>{
              const h=item.weekly?book.definition(item.id,today)?.settings:habits.find(h=>h.id===item.id);
              if(h)setEditing({...h,completed:false,rating:0,memo:""});
            }}
            back={returnFromReview}/>
        ) : (
        <>
        {activeTab !== "matrix" && <>
        {!compactView && <div className="page-intro">
          <h1>오늘도, 나답게 빛나는 하루 <Sparkles size={21} /></h1>
        </div>}
        {closingDay && <p className="closing-reminder">하루를 마무리하는 시간이에요.</p>}
        <StarlitHero
          pulseRef={pulse}
          compact={compactView}
          collection={collection}
          points={ready ? growthPoints : undefined}
          onViewConstellation={ready ? () => setConstellationPage("growth") : undefined}
          celebratedStage={celebration?.scope === scope && celebration.day === today && celebration.collectionId === collection.id ? celebration.stage : null}
        />
        {routineReady && (welcome.pending>0||welcome.announce) && <WeekNotice pending={welcome.pending} open={()=>{
          if(welcome.pending){welcome.mark();openWeekly({type:"confirm"});}
          else showReflection("notice");
        }}/>}
        {lockedTodayOwner && lockedTodayOwner!==collection.id &&
          <p className="growth-delay">{collection.label} · {closingDay?"오늘":"내일"} 오전 5시부터 적립</p>}
        <section className={compactView?"compact-metrics":"metrics"} aria-label="오늘의 통계">
          {!weeklyOnly && <button className="metric completion-metric wh-link" onClick={()=>{
            openDailyHome();
            requestAnimationFrame(()=>document.getElementById("daily-habits")?.scrollIntoView({block:"start"}));
          }}>
            <span className="metric-label">오늘 실천 ›</span>
            <span className="metric-value">{actualScheduledCount ? summary.completed+"/ "+actualScheduledCount : "—"}</span>
          </button>}
          {weeks.length>0 && <button className="metric wh-link" onClick={toWeek}>
            <span className="metric-label">{goalStats.total?"이번 주 목표":"이번 주 습관"} ›</span>
            <span className="metric-value">{goalStats.total ? goalStats.count+" / "+goalStats.total : weeks.length+"개"}</span>
          </button>}
          {(weeklyOnly || !weeks.length) && <div className="metric"><div className="metric-label">연속 실천</div>
            <div className="metric-value">{streak}<span>일</span></div>
          </div>}
        </section>
        </>}
        <div className="dashboard-layout">
          <section className="routine-section" aria-label="습관 목록">
            {activeTab==="matrix"?reviewNav("달력"):<div className="routine-heading">
              <h2>나의 습관</h2>
              <div className="home-actions">
                <button id="home-review" type="button" title="돌아보기" aria-label="돌아보기" onClick={enterReview}>
                  {!visited && <small>돌아보기</small>}<CalendarDays size={19}/>
                </button>
                <button type="button" className="add-button home-icon-action" title="새 습관 추가" aria-label="새 습관 추가" onClick={() => setEditing("new")}>
                  <Plus size={20} aria-hidden="true" />
                </button>
              </div>
            </div>}
            {activeTab!=="matrix" && sampleHabits.length > 0 && (
              <div className="sample-cleanup-strip">
                <span>예시 습관 {sampleHabits.length}개</span>
                <button type="button" onClick={() => setSampleCleanupOpen(true)}>
                  예시 한 번에 정리
                </button>
              </div>
            )}
            {activeTab!=="matrix" && <div className="tabs" role="tablist" aria-label="시간대별 루틴">
              {(
                [
                  { id: "all", label: "전체", Icon: LayoutGrid },
                  { id: "morning", label: "아침", Icon: Sunrise },
                  { id: "day", label: "낮", Icon: Sun },
                  { id: "night", label: "밤", Icon: Moon },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  role="tab"
                  id={`tab-${id}`}
                  aria-selected={activeTab === id}
                  aria-label={label}
                  aria-controls="routine-panel"
                  tabIndex={activeTab === id ? 0 : -1}
                  onKeyDown={(e) => {
                    const ids: Tab[] = [
                      "all",
                      "morning",
                      "day",
                      "night",
                    ];
                    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                      e.preventDefault();
                      const next =
                        ids[
                          (ids.indexOf(id) + (e.key === "ArrowRight" ? 1 : ids.length - 1)) %
                            ids.length
                        ];
                      tabChosenManually.current = true;
                      setActiveTab(next);
                      document.getElementById(`tab-${next}`)?.focus();
                    }
                  }}
                  className={activeTab === id ? "selected" : ""}
                  onClick={() => {
                    tabChosenManually.current = true;
                    setActiveTab(id);
                  }}
                >
                  <Icon size={15} aria-hidden="true" />
                  <span className="tab-label">{label}</span>
                  {(
                    <span className="tab-count">
                      {id === "all"
                        ? scheduledHabits.length
                        : scheduledHabits.filter((h) => visibleInRoutine(h,id))
                            .length}
                    </span>
                  )}
                </button>
              ))}
            </div>}
            <div
              id="routine-panel"
              role={activeTab==="matrix"?undefined:"tabpanel"}
              aria-labelledby={activeTab==="matrix"?undefined:`tab-${activeTab}`}
            >
              {activeTab === "matrix" ? (
                <>
                  <MonthlyMatrix returned={returned} browse={browse} scope={scope} onRecap={openRecap}
                    source={app.snapshot?{state:app.snapshot.state,growth,nativeSave,nativeShare}:null}
                    key={scope} filter={calendarFilter} onFilter={c=>{setCalendarFilter(c);setReportOpen(false);}}
                    month={month} book={book} expanded={reportOpen} onExpand={setReportOpen}
                    onMonthChange={(next) => {
                      // Do not render the new month's statistics before the reset effect.
                      setReportOpen(false);
                      setMonth(next);
                    }}
                    today={today}
                    history={allHistory}
                    onDate={setPastDate}
                    timelineIds={timelineIds}
                    onHabitTimeline={openTimeline}
                    onTimelinePicker={() => openTimeline()}
                  />
                </>
              ) : (
                <>
                  {!weeklyOnly && habits.length>0 && <button id="daily-habits" className="home-fold" aria-expanded={!foldDaily} onClick={()=>setFoldDaily(!foldDaily)}>
                    오늘 <small>{filtered.length}개</small><ChevronDown size={16}/></button>}
                  {!weeklyOnly && (!foldDaily || !habits.length) && (compactView ? (
                    <div className="compact-habit-list" aria-label="간편 습관 목록">
                      {filtered.length === 0 && (
                        <p className="compact-all-done">{emptyRoutineTitle}{isRestDay ? " · 선택한 요일에 다시 만나요." : ""}</p>
                      )}
                      {firstHabitChoices}
                      {filtered.length > 0 && (
                        <>
                          {compactPending.length > 0 && (
                            <div className="compact-habit-group" aria-label="실천할 습관">
                              {compactPending.map(renderCompactCard)}
                            </div>
                          )}
                          {doneHere && completionFeedback}
                          {completedGroup}
                        </>
                      )}
                      {filteredRestingHabits.length > 0 && (
                        <details className="compact-resting-group">
                          <summary>
                            <span><Moon size={16} aria-hidden="true" /> 오늘 쉬는 습관 {filteredRestingHabits.length}개</span>
                            <ChevronDown size={16} aria-hidden="true" />
                          </summary>
                          <div className="compact-resting-list">
                            {filteredRestingHabits.map((habit) => (
                              <button
                                type="button"
                                key={habit.id}
                                onClick={() => setEditing(habit)}
                                aria-label={`${habit.title} 반복 요일 수정`}
                              >
                                <span aria-hidden="true">{habit.icon}</span>
                                <span>{habit.title}</span>
                                <Pencil size={14} aria-hidden="true" />
                              </button>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  ) : (
                    <div className="normal-habit-list">
                      {compactPending.length > 0 && (
                        <div className="habit-grid normal-pending-list" aria-label="실천할 습관">
                          {compactPending.map((habit) => renderCard(habit))}
                        </div>
                      )}
                      {doneHere && completionFeedback}
                      {completedGroup}
                      {!filtered.length && (
                        <div className={`empty-state ${isRestDay ? "is-resting" : ready && isTimeRoutine && scheduledHabits.length > 0 ? "empty-time-routine" : ""}`}>
                          <Leaf size={25} />
                          <h3>{emptyRoutineTitle}</h3>
                          {firstHabitChoices ?? <p>{emptyRoutineDescription}</p>}
                          {ready && habits.length > 0 && !isRestDay && activeTab !== "all" && earlierPendingCount === 0 && (
                            <button className="text-button" onClick={() => {
                              tabChosenManually.current = true;
                              setActiveTab("all");
                            }}>
                              전체에서 보기
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                  {<WeeklySection folded={foldWeek} fold={setFoldWeek} pins={pins} inspect={id=>openDetail(id,true)} returnFocus={returnWeeklyFocus} notify={showToast} key={scope+today} {...weeklyActions} group={activeTab} compact={compactView}/>}
                  {filtered.length+weeks.length>=10 && <button className="home-top" onClick={()=>window.scrollTo(0,0)}>맨 위로 ↑</button>}
                  {!weeklyOnly && !foldDaily && !compactView && filteredRestingHabits.length > 0 && (
                    <section
                      className="resting-habits"
                      aria-label="오늘 쉬는 습관"
                    >
                      <h3>오늘 쉬는 습관</h3>
                      {filteredRestingHabits
                        .map((habit) => (
                          <button
                            key={habit.id}
                            onClick={() => setEditing(habit)}
                            aria-label={`${habit.title} 반복 요일 수정`}
                          >
                            <span aria-hidden="true">{habit.icon}</span>
                            {habit.title}
                            <Pencil size={14} aria-hidden="true" />
                          </button>
                        ))}
                    </section>
                  )}
                  {!weeklyOnly && !foldDaily && earlierPendingCount > 0 && !showRoutineCompletion && (
                    <button
                      type="button"
                      className="earlier-pending-link"
                      onClick={() => {
                        tabChosenManually.current = true;
                        // The shortcut unmounts after switching tabs; transfer
                        // keyboard focus to a control that remains mounted.
                        document.getElementById("tab-all")?.focus();
                        setActiveTab("all");
                      }}
                      aria-label={`다른 시간대에 남은 습관 ${earlierPendingCount}개, 전체 보기`}
                    >
                      <span className="earlier-pending-label">
                        <span className="earlier-pending-dot" aria-hidden="true" />
                        다른 시간대에 남은 습관 <strong>{earlierPendingCount}개</strong>
                      </span>
                      <span className="earlier-pending-action">전체 보기 <ChevronRight size={16} aria-hidden="true" /></span>
                    </button>
                  )}
                </>
              )}
            </div>
          </section>
        </div>
        <StarlitClosingFooter kind="home" completed={summary.completed > 0} hidden={compactView} />
        </>
        )}
      </main>
      {routineReady && weeklyPage && <Modal period={weeklyPage.type==="overview"?weekRange(weekStart(today),today):weeklyPage.type==="confirm"?weekRange(shift(weekStart(today),-7),today):undefined} title={weeklyPage.type==="overview"?"이번 주 현황":weeklyPage.type==="confirm"?"지난주 기록 확인":weeklyPage.type==="review"?"주간 돌아보기":"날짜별 기록"}
        onOriginRemoved={origin => returnWeeklyFocus.current?.(origin.dataset.weeklyDetail ?? "")}
        onClose={()=>openWeekly(null)} scrollKey={weeklyPage.type}>
        {weeklyPage.type==="overview" && <WeekOverview key={scope+today} today={today} save={saveWeeklyRecord} weeks={weeks} scope={scope} art={collectionArt(collection,getConstellationStage(growthPoints).stage).homeSrc} first={welcome.first} hasDaily={habits.length>0}
          onReview={()=>showReflection(welcome.first?"daily":"overview")}/>}
        {weeklyPage.type==="review" && <WeeklyReview {...weeklyActions} onVisit={welcome.mark} beforeBonus={weeklyPage.beforeBonus} week={weeklyPage.week}/>}
        {weeklyPage.type==="confirm" && <WeeklyConfirmation key={scope+today} {...weeklyActions} guard={guardWeekly}
          ready={!!app.snapshot && book.complete && canConfirm(app.snapshot.state,!!app.user)}/>}
        {weeklyPage.type==="detail" && <WeeklyDetail key={weeklyPage.habit+weeklyPage.date} {...weeklyActions}
          guard={guardWeekly} habit={weeklyPage.habit} date={weeklyPage.date}
          edit={settings=>{if(dirtyWeekly.current && !window.confirm("저장하지 않은 기록을 닫을까요?"))return;
            setWeeklyPage(null);setEditing({...settings,completed:false,rating:0,memo:""});}}/>}
      </Modal>}
      {timeline?.pickerOpen && (
        <Modal title="기록을 볼 습관" onClose={closeTimelinePicker} fallbackFocusId="habit-timeline-selector">
          <HabitTimelinePicker habits={timelineHabits} selectedId={timeline.habitId} onSelect={selectTimelineHabit} />
        </Modal>
      )}
      {firstCollectionOpen && (
        <FirstCollectionDialog key={scope} collections={BASE_COLLECTIONS}
          onChoose={app.chooseCollection}
          onRestore={() => { setAccountPage("home"); setAccountOpen(true); }} />
      )}
      {sampleCleanupOpen && (
        <ConfirmDialog
          title={`예시 습관 ${sampleHabits.length}개를 정리할까요?`}
          description={<>
            <span className="confirm-description-line">직접 만든 습관은 그대로 남아요.</span>
            <span className="confirm-description-line">지난 실천 기록도 보존돼요.</span>
          </>}
          cancelLabel="유지하기"
          confirmLabel="예시만 정리"
          busy={sampleCleanupBusy}
          onCancel={() => setSampleCleanupOpen(false)}
          onConfirm={() => { void handleClearSampleHabits(); }}
        />
      )}
      {editing && editorScope.current === scope && (
        <HabitEditor
          key={editing === "new" ? "new" : editing.id}
          habit={
            editing === "new"
              ? undefined
              : habits.find((h) => h.id === editing.id) ?? editing
          }
          today={today}
          weekly={editing==="new" ? undefined : book.definition(editing.id,today)}
          initialTemplate={initialTemplate}
          defaultGroup={
            activeTab === "morning" ||
            activeTab === "day" ||
            activeTab === "night"
              ? activeTab
              : "anytime"
          }
          onSave={(data, meta) => handleSave(data, meta)}
          onDelete={
            editing !== "new"
              ? () => {
                  void handleDelete().catch(() => {});
                }
              : undefined
          }
          onClose={() => setEditing(null)}
          fallbackFocusId={reflectionOpen ? "weekly-reflection-back" : undefined}
          onOriginRemoved={editing === "new" && firstHabitChoices && !reflectionOpen ? () => {
            // The suggestion disappears on save. A rest day or a future rule has no action yet.
            const action = document.querySelector<HTMLButtonElement>('[data-home-record]:not([aria-disabled="true"])');
            (action ?? document.getElementById("tab-all"))?.focus();
          } : undefined}
          guardUnsaved={Boolean(nativeReminders)}
          nativeAlarmEditor={Boolean(nativeReminders)}
          nativeAlarmActive={nativeReminders?.active}
          nativeAlarmIntentEnabled={nativeReminders?.enabled}
          isCurrentEditorScope={() => scope === activeScope.current}
          onEnsureNativeAlarm={nativeReminders ? () => scope === activeScope.current
            ? nativeReminders.onEnabledChange(true) : Promise.resolve(false) : undefined}
          onCheckNativePermissions={nativeReminders?.onCheckPermissions}
          onRequestPermission={nativeReminders?.onRequestPermission}
          onDismissPermission={nativeReminders?.onDismissPermissionOffer}
        />
      )}
      {detail && app.snapshot && (
        <HabitDetail
          insights={{book,pin,pins,history:allHistory,context:{state:app.snapshot.state,member:!!app.user,today,points:collectionGrowth.pointsByCollection,save:saveWeeklyRecord,correct:app.correctDaily}}}
          key={detail.id}
          habit={detail}
          fallbackFocusId={reflectionOpen ? "weekly-reflection-back" : `tab-${activeTab}`}
          guardUnsaved={Boolean(nativeReminders)}
          recordDayChanged={detailDayChanged}
          onClose={() => { setDetailId(null); setNativeDetailOrigin(null); }}
          onEdit={() => {
            setDetailId(null);
            setNativeDetailOrigin(null);
            setEditing(detail);
          }}
          onSave={(data) => {
            // Do not write an open detail draft into another day's record.
            if (nativeDetailOrigin && (nativeDetailOrigin.scope !== activeScope.current ||
                nativeDetailOrigin.day !== recordDayKey(new Date(), app.user ? app.snapshot?.state.timezone : undefined))) {
              showToast("기록 날짜가 바뀌었어요. 오늘의 습관을 다시 열어주세요.");
              return;
            }
            const actionDay = today;
            const actionScope = scope;
            if (!data.completed) setCelebration(null);
            const earnedStage = app.snapshot && earnedStageFromCompletion(
              app.snapshot, visibleHabits, applyDailyRecord(detail, data),
            );
            const firstCompletion = app.snapshot && !hasCelebratedFirstPractice(actionScope) &&
              canCelebrateFirstPractice(app.snapshot, !!app.user, detail, data.completed);
            void (async () => {
              if (!detail.completed && data.completed) {
                const held = new Map(heldCompletionRef.current);
                held.set(detail.id, false);
                heldCompletionRef.current = held;
                setHeldCompletion(held);
                const priorTimer = reorderTimers.current.get(detail.id);
                if (priorTimer) clearTimeout(priorTimer);
                reorderTimers.current.set(detail.id, setTimeout(() => {
                  // Closing the detail dialog may restore focus into the held
                  // card. Its eventual move into the collapsed group must not
                  // strand keyboard focus on the document body.
                  const focusedCard = document.activeElement?.closest<HTMLElement>("[data-habit-id]");
                  if (focusedCard?.dataset.habitId === detail.id) {
                    const survivingControl = document.querySelector<HTMLButtonElement>(
                      compactView ? ".compact-done-toggle:not(.wh-done-toggle)" : ".normal-done-toggle:not(.wh-done-toggle)",
                    ) ?? document.getElementById("tab-" + activeTab);
                    survivingControl?.focus();
                  }
                  const next = new Map(heldCompletionRef.current);
                  next.delete(detail.id);
                  heldCompletionRef.current = next;
                  setHeldCompletion(next);
                  reorderTimers.current.delete(detail.id);
                }, COMPLETION_HOLD_MS));
              }
              await setHabits((prev) =>
                prev.map((h) =>
                  h.id === detail.id ? applyDailyRecord(h, data) : h,
                ),
              );
              uncheckedRatings.delete(detail.id);
              if (earnedStage) showStageCelebration(earnedStage, actionScope, actionDay, collection.id);
              else if (data.completed && !detail.completed) pulse.current?.();
              if (firstCompletion && markFirstPractice(actionScope)) showToast(FIRST_PRACTICE_MESSAGE);
              setDetailId(null);
              setNativeDetailOrigin(null);
            })().catch(() => {});
          }}
        />
      )}
      {constellationOpen && (
        <Modal
          title={constellationPage === "share" ? "별빛 카드" : constellationPage === "collections" ? "별빛 컬렉션" : "나의 별자리"}
          wide
          scrollKey={constellationPage ?? undefined}
          onBack={constellationPage !== "growth" ? () => setConstellationPage("growth") : undefined}
          backLabel="별자리 성장으로 돌아가기"
          onEscape={() => setConstellationPage(constellationPage === "growth" ? null : "growth")}
          onClose={() => setConstellationPage(null)}
        >
          <ConstellationGrowthView
            key={scope}
            collection={collection}
            ownedCollections={collectionCatalog.owned}
            availableCollections={collectionCatalog.available}
            ownedEarnedIds={ownedEarnedIds}
            onClaimCollection={app.claimCollection}
            collectionClaimEnabled={!app.user || (app.online && app.snapshot?.state.collectionOwnedIds !== undefined)}
            selectedCollectionId={collectionGrowth.selectedId}
            onChooseCollection={async (id) => {
              const actionScope = scope;
              await app.chooseCollection(id);
              if (activeScope.current === actionScope) setConstellationPage("growth");
            }}
            collectionGalleryOpen={constellationPage === "collections"}
            onOpenCollectionGallery={() => setConstellationPage("collections")}
            collectionPreferenceLoaded={routineReady}
            pointsByCollection={collectionGrowth.pointsByCollection}
            totalPoints={committedTotalPoints}
            savedMilestone={savedMilestone}
            lockedTodayOwner={lockedTodayOwner}
            points={growthPoints}
            completedHabits={growth.totalCompletedHabits}
            streak={streak}
            previewOpen={constellationPage === "share"}
            onCreatePreview={() => setConstellationPage("share")}
            nativeShare={nativeShare}
            nativeSave={nativeSave}
          />
        </Modal>
      )}
      </>
      )}
      {accountOpen && (
        <Modal
          accountScreen
          scrollKey={accountPage}
          title={accountPage === "home" ? "내 계정" : accountPage === "records" ? "데이터 관리" : accountPage === "import" ? "비회원 기록 가져오기" : accountPage === "settings" ? "앱 설정" : accountPage === "help" ? "사용 안내" : accountPage === "security" ? "계정 관리" : accountPage === "privacy" ? "개인정보처리방침" : accountPage === "withdraw" ? "회원 탈퇴" : accountPage === "login" ? "로그인" : accountPage === "signup" ? "회원가입" : "비밀번호 찾기"}
          onClose={() => { if (!app.deletingAccount) { setAccountOpen(false); setAccountPage("home"); } }}
          backLabel={accountPage === "withdraw" ? "계정 관리로" : "내 계정으로"}
          onBack={accountPage !== "home" ? () => { if (!app.deletingAccount) setAccountPage(accountPage === "withdraw" ? "security" : "home"); } : undefined}
          onEscape={() => {
            if (app.deletingAccount) return;
            if (accountPage !== "home") setAccountPage(accountPage === "withdraw" ? "security" : "home");
            else { setAccountOpen(false); setAccountPage("home"); }
          }}
        >
          <AccountPanel
            key={app.user?.id ?? "guest"}
            app={app}
            page={accountPage}
            onNavigate={setAccountPage}
            theme={themeMode}
            onThemeChange={setThemeMode}
            compactView={compactView}
            onCompactViewChange={setCompactView}
            nativeReminders={nativeReminders}
            nativeUpdates={nativeUpdates}
            updateBlocked={Boolean(app.busy || completionOverrides.size || storageWarning || !routineReady)}
            nativeBackup={Boolean(nativeBackupExport)}
            onInstall={installEvent ? () => {
              void (async () => {
                try {
                  await installEvent.prompt();
                  const choice = await installEvent.userChoice;
                  if (choice.outcome === "accepted") showToast("별하루를 설치했어요!");
                  setInstallEvent(null);
                } catch {
                  showToast("설치를 시작하지 못했어요. 잠시 후 다시 시도해주세요.");
                }
              })();
            } : undefined}
          />
        </Modal>
      )}
      {reviewHelp && <Modal title="돌아보기 안내" onClose={()=>setReviewHelp(false)}>
        <p>월요일 오전 5시부터 새 주가 시작돼요. 달성률에는 기록이 있는 날의 예정된 습관만 포함돼요. 오늘과 어제의 기록만 수정할 수 있어요.</p>
        <p>월간·연간 결산은 다음 달 또는 다음 해 2일 오전 5시에 보관함에서 열려요.</p>
      </Modal>}
      {calendarHelp && <Modal title="달력 보는 법" onClose={()=>setCalendarHelp(false)}>
        <div className="cal-help">
          <p>월요일부터 시작하며 오전 5시에 다음 날로 넘어가요.</p>
          <p>예정된 일일 습관을 더 많이 완료할수록 날짜가 밝아져요. 테두리는 오늘, ✦는 주간 목표를 실천한 날이에요.</p>
          <p>실천한 날과 총 실천에는 일일 습관과 주간 목표가 포함돼요. 같은 날 여러 번 실천해도 하루로 세고, 주간 제한 기록은 제외해요.</p>
          <p>주별 결과는 다른 달에 걸쳐도 월요일부터 일요일까지 계산해요. 월간 횟수는 해당 월에 기록한 것만 세요.</p>
          <p>일일 습관 달성률은 완료 횟수를 예정 횟수로 나눈 값이에요. 쉬는 날과 기록이 없는 날은 계산에서 빼요.</p>
        </div>
      </Modal>}
      {routineReady && pastDate && (
        <Modal
          title={`${Number(pastDate.slice(5, 7))}월 ${Number(pastDate.slice(8))}일의 별 기록`}
          scrollKey={pastDate}
          onClose={() => setPastDate(null)}
        >
          <CalendarDay day={pastDate} today={today} history={allHistory} filter={calendarFilter}
            book={book} move={setPastDate} open={habit=>{
              setPastDate(null);openWeekly({type:"detail",habit,date:pastDate});
            }}/>
        </Modal>
      )}
      {feedback}
      {routineReady && <SyncNotice
        error={app.error}
        storageWarning={storageWarning}
        scope={scope}
        onRetry={() => app.sync()}
        onOpenLogin={() => { setAccountPage("login"); setAccountOpen(true); }}
        onOpenRecords={() => { setAccountPage("records"); setAccountOpen(true); }}
      />}
    </div>
  );
}
