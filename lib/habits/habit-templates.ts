import type { TimeGroup } from "./domain";
import type { Rule } from "./weekly-policy";
import { scheduledTimeGroup } from "./habit-editor-time";

export type HabitTemplate = {
  title: string;
  icon: string;
  timeGroup: TimeGroup;
  scheduledTime?: string;
  rule?: Rule;
};

const EMOJIS = [
  "💧",
  "🏃‍♂️",
  "🥗",
  "📚",
  "🧘‍♂️",
  "✍️",
  "💪",
  "🌱",
  "🎨",
  "💻",
  "🛏️",
  "🎵",
];
const MORE_EMOJIS = [
  "💊", "🌙", "☕", "❤️", "🥾", "🚶", "🚴", "🏊",
  "🤸", "🪥", "🧹", "🧺", "🍳", "🪴", "📝", "✅",
  "📅", "📖", "💌", "🧠", "🗂️", "🙏", "🍎", "🧗",
  "🏃", "🏋️", "🥊", "🏸", "🎾", "⚽", "🏀", "🏔️", "🏓", "🧘",
  "🚭", "🌿", "🫖", "🫧", "🗓️",
  "🍔", "🍕", "🍰", "🥤", "🥦",
  "📱", "🎮", "🛒", "💳", "📺",
  "🎧", "🎹", "🧩", "🗣️", "🎓",
];

// Preserve the original shortcuts and fixed palette order in both editors.
export const QUICK_HABIT_ICONS = ["💧", "🏃‍♂️", "📚", "🧘‍♂️", "🌱"];
export const HABIT_ICONS = [
  ...QUICK_HABIT_ICONS,
  ...EMOJIS.filter(icon => !QUICK_HABIT_ICONS.includes(icon)),
  ...MORE_EMOJIS,
];

const basic: HabitTemplate[] = [
  { title: "물 마시기", icon: "💧", timeGroup: "morning", scheduledTime: "07:00" },
  { title: "가벼운 운동", icon: "🏃", timeGroup: "morning", scheduledTime: "07:30" },
  { title: "10분 산책", icon: "🚶", timeGroup: "day", scheduledTime: "13:00" },
  { title: "집중 25분", icon: "💻", timeGroup: "day", scheduledTime: "14:00" },
  { title: "독서 20분", icon: "📚", timeGroup: "night", scheduledTime: "21:30" },
  { title: "하루 기록하기", icon: "✍️", timeGroup: "night", scheduledTime: "21:00" },
  { title: "스트레칭", icon: "🧘", timeGroup: "night", scheduledTime: "22:00" },
  { title: "일찍 잠들기", icon: "🌙", timeGroup: "night", scheduledTime: "23:00" },
  { title: "영양제 챙기기", icon: "💊", timeGroup: "morning", scheduledTime: "08:00" },
  { title: "아침 산책", icon: "🚶", timeGroup: "morning", scheduledTime: "08:00" },
  { title: "건강한 점심", icon: "🥗", timeGroup: "day", scheduledTime: "12:30" },
  { title: "오늘 할 일 정리", icon: "✅", timeGroup: "morning", scheduledTime: "09:00" },
  { title: "명상 5분", icon: "🧘‍♂️", timeGroup: "night", scheduledTime: "21:30" },
  { title: "감사 3가지 적기", icon: "🙏", timeGroup: "night", scheduledTime: "22:00" },
  { title: "영어 10분", icon: "📖", timeGroup: "day", scheduledTime: "12:00" },
  { title: "공부 30분", icon: "💻", timeGroup: "night", scheduledTime: "20:00" },
  { title: "책상 정리", icon: "🗂️", timeGroup: "day", scheduledTime: "16:00" },
  { title: "피부 관리", icon: "🌱", timeGroup: "night", scheduledTime: "22:30" },
  { title: "내일 준비하기", icon: "📅", timeGroup: "night", scheduledTime: "21:30" },
  { title: "방 정리하기", icon: "🧹", timeGroup: "day", scheduledTime: "16:00" },
];

export const QUICK_TEMPLATES = ["독서 20분", "물 마시기", "10분 산책"].map(
  title => basic.find(template => template.title === title)!,
);

function goal(title: string, icon: string, scheduledTime: string, n: number, once = true): HabitTemplate {
  return {title, icon, scheduledTime, timeGroup: scheduledTimeGroup(scheduledTime)!, rule: {mode:"goal", n, once}};
}

// A limit counts actual occurrences and never opts the user into a reminder.
function limit(title: string, icon: string, n: number, timeGroup: TimeGroup = "night", once = true): HabitTemplate {
  return {title, icon, timeGroup, rule:{mode:"limit", n, once}};
}

export const TEMPLATE_GROUPS: Record<string, HabitTemplate[]> = {
  기본: basic,
  운동: [
    goal("러닝 20분", "🏃", "07:00", 3),
    goal("근력 운동", "🏋️", "19:00", 3),
    goal("자전거 타기", "🚴", "08:00", 2),
    goal("배드민턴", "🏸", "19:00", 2),
    goal("수영", "🏊", "07:30", 2),
    goal("등산", "🏔️", "08:00", 1),
    goal("복싱", "🥊", "20:00", 2),
    goal("계단 오르기", "🥾", "12:30", 5, false),
  ],
  "금연·금주": [
    limit("금연", "🚭", 0),
    limit("금주", "🫖", 0),
    limit("음주 줄이기", "🗓️", 2),
    {title:"담배 없이 보낸 하루", icon:"🌿", timeGroup:"night", scheduledTime:"22:00"},
    {title:"술 없이 보낸 하루", icon:"🫧", timeGroup:"night", scheduledTime:"22:00"},
  ],
  식습관: [
    limit("야식 줄이기", "🍕", 1),
    limit("배달 음식 줄이기", "🍔", 2, "day", false),
    limit("단 음료 줄이기", "🥤", 3, "day", false),
    goal("채소 챙겨 먹기", "🥦", "12:00", 5),
  ],
  "생활 절제": [
    goal("잠들기 전 휴대폰 내려놓기", "📱", "22:00", 5),
    limit("게임 줄이기", "🎮", 2),
    limit("충동구매 줄이기", "🛒", 1, "day", false),
    limit("늦은 밤 TV 시청 줄이기", "📺", 2),
  ],
  자기계발: [
    goal("외국어 듣기 15분", "🎧", "08:00", 4),
    goal("회화 연습", "🗣️", "12:30", 3),
    goal("악기 연습 20분", "🎹", "19:30", 3),
    goal("온라인 강의 듣기", "🎓", "20:00", 2),
  ],
};
