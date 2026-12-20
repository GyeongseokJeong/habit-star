import { useState } from "react";
import { Check } from "lucide-react";
import {
  choiceKey,
  type CalendarChoice,
  type CalendarSummary,
} from "@/lib/habits/calendar-summary";

export function CalendarFilter({
  value,
  choices,
  stats,
  select,
}: {
  value: CalendarChoice | null;
  choices: CalendarChoice[];
  stats: CalendarSummary;
  select: (c: CalendarChoice | null) => void;
}) {
  const [query, setQuery] = useState("");
  const list = choices.filter((c) =>
    c.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <div className="cal-list">
      {choices.length > 12 && (
        <input
          type="search"
          value={query}
          aria-label="습관 검색"
          placeholder="습관 검색"
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <button aria-pressed={!value} onClick={() => select(null)}>
        전체 습관 {!value && <Check size={18} />}
      </button>
      {(["daily", "goal", "limit"] as const).map((kind) => {
        const group = list.filter((c) => c.kind === kind);
        if (!group.length) return null;
        return (
          <section key={kind}>
            <h4>
              {
                { daily: "일일 습관", goal: "주간 목표", limit: "주간 제한" }[
                  kind
                ]
              }
            </h4>
            {group.map((c) => {
              const key = choiceKey(c),
                row = stats.rows.get(key),
                active = value && key === choiceKey(value);
              return (
                <button
                  key={key}
                  aria-pressed={!!active}
                  onClick={() => select(c)}
                >
                  <span aria-hidden="true">{c.icon}</span>
                  <span>{c.title}</span>
                  <small>
                    {kind === "daily"
                      ? (row?.days.size ?? 0) + "일"
                      : (row?.count ?? 0) + "회"}
                  </small>
                  {active && <Check size={16} />}
                </button>
              );
            })}
          </section>
        );
      })}
      {!list.length && (
        <p>{query ? "검색 결과가 없어요." : "선택할 습관이 없어요."}</p>
      )}
    </div>
  );
}
