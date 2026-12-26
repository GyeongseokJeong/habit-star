"use client";

import { useState, type ReactNode } from "react";
import { CheckCircle2, ChevronDown, ChevronUp } from "lucide-react";

const labels = {
  daily: "완료한 습관",
  today: "오늘 실천한 습관",
  achieved: "이번 주 달성",
};

// Each group owns its disclosure state. Unmount empty groups and key them
// by view so a previous filter's open list cannot leak into the next one.
export function CompletedGroup<T>({ kind, compact, items, renderItem, nudge, defaultOpen = false }: {
  kind: keyof typeof labels;
  compact: boolean;
  items: readonly T[];
  renderItem: (item: T) => ReactNode;
  nudge?: 0 | 1 | 2;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const mode = compact ? "compact" : "normal";
  const weekly = kind !== "daily";
  const name = weekly ? "wh-" + kind : mode;
  const listId = name + "-completed-list";
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <section className="completed-group" aria-label={labels[kind]}>
      <button type="button"
        className={`done-toggle ${mode}-done-toggle${weekly ? " wh-done-toggle " + name + "-toggle" : ""}${nudge ? " completion-nudge completion-nudge-" + nudge : ""}`}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen(value => !value)}>
        <span><CheckCircle2 size={18} aria-hidden="true" />{labels[kind]} {items.length}개</span>
        <Chevron size={17} aria-hidden="true" />
      </button>
      {open && (
        <div id={listId} className={"completed-list " + listId}>
          {items.map(renderItem)}
        </div>
      )}
    </section>
  );
}
