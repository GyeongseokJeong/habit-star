"use client";

import { useState } from "react";
import { ArrowLeft, Check, ChevronDown, ChevronRight, Star } from "lucide-react";
import type { HabitTimeline, HabitTimelineRecord } from "@/lib/habits/habit-timeline";

const PAGE_SIZE = 40;
const weekdays = ["일", "월", "화", "수", "목", "금", "토"];

function monthLabel(month: string) {
  return `${month.slice(0, 4)}년 ${Number(month.slice(5, 7))}월`;
}
function dayLabel(day: string) {
  return `${Number(day.slice(8))}일 (${weekdays[new Date(day + "T12:00:00Z").getUTCDay()]})`;
}

function TimelineRecord({ record }: { record: HabitTimelineRecord }) {
  return (
    <li className="habit-timeline-record">
      <div className="habit-timeline-record-line">
        <time dateTime={record.day}>{dayLabel(record.day)}</time>
        {record.weekly ? <span className="habit-timeline-memo-label">{record.weekly}{record.rating ? " · "+record.rating+"점" : ""}</span> : record.rating > 0 ? (
          <span className="habit-timeline-rating"><Star size={15} fill="currentColor" aria-hidden="true" /> <span>{record.rating}점</span></span>
        ) : record.completed ? (
          <span className="habit-timeline-completed"><Check size={16} aria-hidden="true" /> 실천 완료</span>
        ) : (
          <span className="habit-timeline-memo-label">메모 기록</span>
        )}
      </div>
      {record.memo.trim() && <p className="habit-timeline-memo">{record.memo}</p>}
    </li>
  );
}

export function HabitTimelineView({ habit, originMonth, onBack, onPick }: {
  habit: HabitTimeline | undefined;
  originMonth: string;
  onBack: () => void;
  onPick: () => void;
}) {
  const [showRecent, setShowRecent] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const records = habit?.records ?? [];
  const monthStart = records.findIndex(record => record.day.startsWith(originMonth + "-"));
  const start = !showRecent && monthStart > 0 ? monthStart : 0;
  const groups = new Map<string, HabitTimelineRecord[]>();
  for (const record of records.slice(start, start + limit)) {
    const month = record.day.slice(0, 7);
    const group = groups.get(month) ?? [];
    group.push(record);
    groups.set(month, group);
  }

  return (
    <section className="habit-timeline" aria-labelledby="habit-timeline-heading">
      <header className="habit-timeline-header">
        <button type="button" id="habit-timeline-back" className="weekly-reflection-back" onClick={onBack} aria-label="달력으로 돌아가기">
          <ArrowLeft size={18} aria-hidden="true" /> 달력으로
        </button>
        <h1 id="habit-timeline-heading">습관별 기록</h1>
      </header>
      <button type="button" id="habit-timeline-selector" className="habit-timeline-selector" aria-haspopup="dialog"
        aria-label={habit ? `기록을 볼 습관: ${habit.title}` : "기록을 볼 습관 선택"} onClick={onPick}>
        {habit && <span className="habit-timeline-icon" aria-hidden="true">{habit.icon}</span>}
        <span className="habit-timeline-selected-name">{habit?.title ?? "습관 선택"}</span>
        {habit && !habit.isCurrent && <span className="habit-timeline-archived">이전 습관</span>}
        <ChevronDown size={20} aria-hidden="true" />
      </button>
      <p className="habit-timeline-intro">실천의 순간을 다시 만나봐요.</p>
      {start > 0 && (
        <button type="button" className="habit-timeline-more" onClick={() => { setShowRecent(true); setLimit(PAGE_SIZE); }}>
          최근 기록 보기 <ChevronRight size={16} aria-hidden="true" />
        </button>
      )}
      {groups.size > 0 ? (
        <div className="habit-timeline-months">
          {[...groups].map(([month, entries]) => (
            <section className="habit-timeline-month" key={month} aria-labelledby={`habit-timeline-month-${month}`}>
              <h2 id={`habit-timeline-month-${month}`}>{monthLabel(month)}</h2>
              <ul>{entries.map(record => <TimelineRecord key={record.day} record={record} />)}</ul>
            </section>
          ))}
          {start + limit < records.length && (
            <button type="button" className="habit-timeline-more" onClick={() => setLimit(value => value + PAGE_SIZE)}>이전 기록 더 보기 <ChevronDown size={16} aria-hidden="true" /></button>
          )}
        </div>
      ) : <p className="habit-timeline-empty">아직 남겨진 기록이 없어요.</p>}
    </section>
  );
}

export function HabitTimelinePicker({ habits, selectedId, onSelect }: {
  habits: HabitTimeline[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="habit-timeline-picker">
      {habits.length === 0 && <p className="habit-timeline-empty">아직 남겨진 기록이 없어요.</p>}
      {[true, false].map(isCurrent => {
        const group = habits.filter(habit => habit.isCurrent === isCurrent);
        if (!group.length) return null;
        return (
          <section key={String(isCurrent)} aria-labelledby={`timeline-picker-${isCurrent}`}>
            <h3 id={`timeline-picker-${isCurrent}`}>{isCurrent ? "현재 습관" : "이전 습관"}</h3>
            <ul>
              {group.map(habit => {
                const sameTitle = group.filter(other => other.title === habit.title);
                const selected = habit.id === selectedId;
                return (
                  <li key={habit.id}>
                    <button type="button" className="habit-timeline-option" aria-pressed={selected} onClick={() => onSelect(habit.id)}>
                      <span className="habit-timeline-icon" aria-hidden="true">{habit.icon}</span>
                      <span className="habit-timeline-option-name">
                        {habit.title}
                        {sameTitle.length > 1 && <small>같은 이름 {sameTitle.indexOf(habit) + 1} · 최근 기록 {habit.records[0].day}</small>}
                      </span>
                      {selected ? <Check size={19} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
