import { useLayoutEffect, useRef, useState } from "react";
import { ListChecks, Search, Sparkles, X } from "lucide-react";
import type { Report, SealedRow } from "@/lib/habits/sealed-recap";

export type RecapPopup = {
  kind: "help" | "records";
  trigger: HTMLButtonElement;
};

function RecordGroup({
  rows,
  limit = false,
}: {
  rows: SealedRow[];
  limit?: boolean;
}) {
  if (!rows.length) return null;
  return (
    <section className={limit ? "rec-group rec-limits" : "rec-group"}>
      <h3>
        {limit ? "제한 기록" : "실천 기록"} <span>{rows.length}개</span>
        {limit && <small>총 실천에서 제외</small>}
      </h3>
      <ul>
        {rows.map((row) => (
          <li className="rec-highlight" key={row.kind + ":" + row.id}>
            <span aria-hidden="true">{row.icon}</span>
            <div>
              {row.title}
              <small>
                {row.kind === "daily"
                  ? "일일 습관"
                  : limit
                    ? "주간 제한"
                    : "주간 목표"}
              </small>
            </div>
            <strong>
              {row.days}일{limit && " 발생"}
              {(row.kind === "goal" || (limit && row.count !== row.days)) &&
                " · " + row.count + "회"}
            </strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Records({
  matches,
  searchable,
  search,
  query,
}: {
  matches: SealedRow[];
  searchable: boolean;
  query: string;
  search: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [query]);
  return (
    <>
      {searchable && (
        <label className="rec-finder">
          <Search size={18} aria-hidden="true" />
          <input
            ref={input}
            type="search"
            aria-label="습관 검색"
            placeholder="습관 검색"
            autoComplete="off"
            value={query}
            onChange={(e) => search(e.currentTarget.value)}
          />
        </label>
      )}
      <div
        className="rec-list"
        role="region"
        aria-label="습관별 기록 목록"
        tabIndex={0}
        ref={list}
      >
        <RecordGroup rows={matches.filter((row) => row.kind !== "limit")} />
        <RecordGroup
          rows={matches.filter((row) => row.kind === "limit")}
          limit
        />
        {!matches.length && (
          <div className="rec-no-match">
            <Search size={24} aria-hidden="true" />
            <p>일치하는 습관이 없어요.</p>
            <button
              type="button"
              onClick={() => {
                search("");
                input.current?.focus();
              }}
            >
              전체 보기
            </button>
          </div>
        )}
      </div>
    </>
  );
}

export function RecapSheet({
  report,
  popup,
  close,
}: {
  report: Report;
  popup: RecapPopup;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const annual = !!report.months;
  const { trigger, kind } = popup;
  const records = kind === "records";
  const [query, search] = useState("");
  const term = query.trim().toLowerCase();
  const { rows } = report;
  const matches = term
    ? rows.filter((row) => row.title.toLowerCase().includes(term))
    : rows;
  const searchable = records && rows.length >= 9;
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => {
      el.close();
      if (trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [trigger]);

  // A mobile keyboard may resize only the visual viewport. Keep the
  // search field and the last result reachable without panning the page.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!searchable || !viewport) return;
    const el = dialog.current!;
    const fit = () => {
      if (viewport.scale !== 1) return;
      const inset = Math.max(
        0,
        window.innerHeight - viewport.height - viewport.offsetTop,
      );
      el.style.bottom = inset + "px";
      el.style.setProperty("--rec-height", viewport.height * 0.88 + "px");
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
      el.style.removeProperty("--rec-height");
      el.style.removeProperty("bottom");
    };
  }, [searchable]);

  return (
    <dialog
      ref={dialog}
      className="rec-sheet"
      aria-labelledby="rec-sheet-title"
      aria-describedby={records ? undefined : "rec-sheet-help"}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const stops = event.currentTarget.querySelectorAll<HTMLElement>(
          'button, input, [tabindex="0"]',
        );
        const first = stops[0],
          last = stops[stops.length - 1];
        if (event.target === (event.shiftKey ? first : last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        className={
          searchable ? "rec-sheet-panel rec-searchable" : "rec-sheet-panel"
        }
      >
        <div
          className="rec-grip"
          aria-hidden="true"
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            drag.current = { x: e.clientX, y: e.clientY };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
          onPointerUp={(e) => {
            const start = drag.current;
            if (!start || !e.isPrimary) return;
            drag.current = null;
            if (
              e.clientY - start.y >
              Math.max(42, Math.abs(e.clientX - start.x))
            )
              close();
          }}
        />
        {/* Android Back targets the last button in .modal-top. */}
        <div className="modal-top">
          {records ? (
            <ListChecks
              className="rec-list-icon"
              size={18}
              aria-hidden="true"
            />
          ) : (
            <Sparkles size={18} aria-hidden="true" />
          )}
          <h2 id="rec-sheet-title">
            {records
              ? "습관별 기록"
              : annual
                ? "연간 결산 안내"
                : "월간 결산 안내"}
          </h2>
          {records && (
            <span className="rec-quantity" role="status" aria-atomic="true">
              {term && <>{matches.length}/</>}
              {rows.length}개
            </span>
          )}
          <button type="button" aria-label="닫기" onClick={close}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {records ? (
          <Records
            matches={matches}
            searchable={searchable}
            query={query}
            search={search}
          />
        ) : (
          <div className="rec-help" id="rec-sheet-help" tabIndex={0}>
            <p>
              {report.baseline
                ? "처음 보관한 기록을 기준으로 만든 결산이에요."
                : annual
                  ? "매년 1월 2일 오전 5시에 지난해 결산이 완성돼요."
                  : "매월 2일 오전 5시에 지난달 결산이 완성돼요."}
            </p>
            <p>이후 변경된 기록은 달력에서 확인할 수 있어요.</p>
          </div>
        )}
      </div>
    </dialog>
  );
}
