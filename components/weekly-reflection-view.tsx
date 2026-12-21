import {useState,type ReactNode} from "react";
import type {History} from "@/lib/habits/domain";
import type {WeeklyBook} from "@/lib/habits/weekly";
import {CalendarTrend} from "./calendar-trend";
import { ArrowLeft, ArrowRight, CalendarDays, CheckCircle2, Pencil, Sparkles, Star } from "lucide-react";
import { StarlitClosingFooter } from "@/components/starlit-closing-footer";
import { summarizeTodayRecovery, type WeeklyReflection } from "@/lib/habits/weekly-reflection";

function shortDate(day: string) {
  const [, month, date] = day.split("-").map(Number);
  return `${month}월 ${date}일`;
}

function nextDateLabel(day: string) {
  const date = new Date(`${day}T12:00:00Z`);
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][date.getUTCDay()];
  return `${shortDate(day)}(${weekday})`;
}

export function WeeklyReflectionView({
  reflection, history, book, weeklyView,origin,
  onBack,
  onToday,
  onRecord,
  onEdit,
}: {
  reflection: WeeklyReflection | null;
  history: History;
  book: WeeklyBook;
  weeklyView: ReactNode;origin:"overview"|"notice"|"daily"|"calendar";
  onBack: () => void;
  onToday: () => void;
  onRecord: (habitId: string) => void;
  onEdit: (habitId: string) => void;
}) {
  const [weekly,setWeekly]=useState(origin==="overview"||origin==="notice");
  const back=origin==="calendar"?"달력":origin==="notice"?"홈":"이번 주 현황";
  const recovery = reflection?.status === "restart"
    ? summarizeTodayRecovery(reflection.recommendations)
    : null;
  return (
    <section className="weekly-reflection" aria-label={weekly?"주간 돌아보기":"최근 7일 돌아보기"}>
      <div className="weekly-reflection-header">
        <button type="button" id="weekly-reflection-back" className="weekly-reflection-back" aria-label={back+"으로 돌아가기"} onClick={onBack}>
          <ArrowLeft size={19} aria-hidden="true" />
          <span>{back}으로</span>
        </button>
        <h1>{weekly?"주간 돌아보기":"최근 7일 돌아보기"}</h1>
        <p>{weekly?"최근 종료된 4주 · 월요일 시작":reflection ? `${shortDate(reflection.startDay)} – ${shortDate(reflection.endDay)}` : "기록을 살펴보고 있어요"}</p>
      </div>

      <div className="cal-review-switch" role="group" aria-label="돌아보기 기간">
        <button aria-pressed={!weekly} onClick={()=>setWeekly(false)}>일일 습관</button>
        <button aria-pressed={weekly} onClick={()=>setWeekly(true)}>주간 습관</button>
      </div>
      {!weekly && reflection?.startDay && <CalendarTrend history={history} book={book} start={reflection.startDay}/>}
      {weekly?weeklyView:!reflection ? (
        <div className="weekly-reflection-empty" role="status">최근 기록을 준비하고 있어요.</div>
      ) : reflection.status === "insufficient" ? (
        <div className="weekly-reflection-empty" role="status">
          <Sparkles size={22} aria-hidden="true" />
          <h2>조금 더 기록이 쌓이면 알려드릴게요.</h2>
          <p>아직은 습관의 흐름을 판단하기 어려워요. 오늘의 작은 실천부터 이어가 봐요.</p>
          <button type="button" className="weekly-reflection-today" onClick={onToday}>오늘의 습관 보기 <ArrowRight size={16} aria-hidden="true"/></button>
        </div>
      ) : reflection.status === "restart" ? (
        <>
          <div className="weekly-reflection-intro">
            <h2>{recovery?.allCompletedToday ? "✨ 오늘도 다시 이어갔어요" : "🌱 다시 이어갈 습관"}</h2>
            <p>{recovery?.completedToday
              ? `놓쳤던 습관 ${recovery.completedToday}개를 오늘 실천했어요.`
              : "작은 실천부터 다시 시작해 봐요."}</p>
          </div>
          <div className="weekly-reflection-list">
            {recovery?.ordered.map((habit) => (
              <article key={habit.id} className="weekly-reflection-card">
                <div className="weekly-reflection-card-top">
                  <span className="weekly-reflection-emoji" aria-hidden="true">{habit.icon}</span>
                  <div className="weekly-reflection-card-info">
                    <h3>{habit.title}</h3>
                    <p>확인된 예정일 {habit.observedDays}일 중 {habit.completedDays}일 실천</p>
                    <div className="weekly-reflection-schedule">
                      <span className="weekly-reflection-schedule-label">
                        <CalendarDays size={15} aria-hidden="true" />
                        <span>{habit.currentScheduleLabel}</span>
                      </span>
                      {!habit.todayCompleted && (
                        <button type="button" className="weekly-reflection-edit" aria-label={`${habit.title} 습관 수정`} onClick={() => onEdit(habit.id)}>
                          <Pencil size={15} aria-hidden="true" /> 수정
                        </button>
                      )}
                    </div>
                  </div>
                </div>
                <div className="weekly-reflection-card-bottom">
                  {habit.todayScheduled && !habit.todayCompleted ? (
                    <>
                      <span><CalendarDays size={15} aria-hidden="true" /> 오늘 예정</span>
                      <button type="button" className="weekly-reflection-record" onClick={() => onRecord(habit.id)}>
                        오늘 기록하기 <ArrowRight size={16} aria-hidden="true" />
                      </button>
                    </>
                  ) : habit.todayCompleted ? (
                    <span className="weekly-reflection-completed"><CheckCircle2 size={16} aria-hidden="true" /> 오늘 실천 완료</span>
                  ) : habit.nextScheduledDay ? (
                    <span><CalendarDays size={15} aria-hidden="true" /> 다음 예정일 · {nextDateLabel(habit.nextScheduledDay)}</span>
                  ) : (
                    <span>다음 실천을 준비하고 있어요.</span>
                  )}
                </div>
              </article>
            ))}
          </div>
          {reflection.encouragingHabit && (
            <p className="weekly-reflection-encouragement">
              <Star size={18} aria-hidden="true" />
              {reflection.encouragingHabit.title}은 꾸준히 이어가고 있어요.
            </p>
          )}
        </>
      ) : (
        <div className="weekly-reflection-empty" role="status">
          <Sparkles size={22} aria-hidden="true" />
          <h2>{reflection.status === "steady" ? "꾸준히 이어가고 있어요. ✨" : "나만의 속도로 이어가 봐요."}</h2>
          <p>{reflection.status === "steady"
            ? `${reflection.encouragingHabit?.title ?? "작은 습관"}에서 꾸준한 실천이 보여요.`
            : "최근 기록에서 특별히 추천할 습관은 없어요. 다음 작은 실천도 응원할게요."}</p>
          <button type="button" className="weekly-reflection-today" onClick={onToday}>오늘의 습관 보기 <ArrowRight size={16} aria-hidden="true"/></button>
        </div>
      )}
      {reflection && !weekly && <StarlitClosingFooter kind="reflection" />}
    </section>
  );
}
