import { CalendarDays, LayoutGrid, Moon, Plus, Sun, Sunrise } from "lucide-react";
import { TIME_GROUP_LABELS, type RoutinePeriod } from "@/lib/habits/time-tab";

const tabs = [
  { id: "all", label: "전체", Icon: LayoutGrid },
  { id: "morning", label: TIME_GROUP_LABELS.morning, Icon: Sunrise },
  { id: "day", label: TIME_GROUP_LABELS.day, Icon: Sun },
  { id: "night", label: TIME_GROUP_LABELS.night, Icon: Moon },
] as const;

type HomeTab = (typeof tabs)[number]["id"];

export function HomeRoutineBar({ active, remaining, onSelect, onReview, onAdd }: {
  active: "all" | RoutinePeriod;
  remaining: number | null;
  onSelect: (id: HomeTab) => void;
  onReview: () => void;
  onAdd: () => void;
}) {
  const period = active === "all" ? "하루" : tabs.find(tab => tab.id === active)?.label ?? "언제든";
  return (
    <div className="home-routine-bar">
      <div className="routine-heading">
        <h2>나의 {period} 습관</h2>
        <small role="status" aria-atomic="true">
          {remaining === null ? null : remaining ? remaining + "개 남음" : "모두 완료"}
        </small>
        <div className="home-actions">
          <button id="home-review" className="home-icon-action" type="button" title="돌아보기" aria-label="돌아보기" onClick={onReview}>
            <CalendarDays size={19} aria-hidden="true" />
          </button>
          <button type="button" className="add-button home-icon-action" title="새 습관 추가" aria-label="새 습관 추가" onClick={onAdd}>
            <Plus size={20} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div className="tabs" role="tablist" aria-label="시간대별 루틴">
        {tabs.map(({ id, label, Icon }, index) => (
          <button
            type="button"
            key={id}
            role="tab"
            id={`tab-${id}`}
            aria-selected={active === id}
            aria-label={label}
            aria-controls="routine-panel"
            tabIndex={active === id ? 0 : -1}
            onKeyDown={(event) => {
              const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
              if (!step) return;
              event.preventDefault();
              const next = tabs[(index + step + tabs.length) % tabs.length].id;
              onSelect(next);
              document.getElementById(`tab-${next}`)?.focus({preventScroll: true});
            }}
            className={active === id ? "selected" : ""}
            onClick={() => onSelect(id)}
          >
            <Icon size={15} aria-hidden="true" />
            <span className="tab-label">{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
