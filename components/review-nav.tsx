import {
  Sparkles,
  Archive,
  ArrowLeft,
  CalendarDays,
  ChartNoAxesColumn,
  Info,
} from "lucide-react";
export type ReviewTab = "달력" | "습관" | "보관함";

export function ReviewNav({
  active,
  select,
  back,
  backLabel = "홈으로 돌아가기",
  help,
  fresh,
  insights,
}: {
  active: ReviewTab;
  select: (tab: ReviewTab) => void;
  back: () => void;
  backLabel?: string;
  help: () => void;
  fresh: boolean;
  insights?: () => void;
}) {
  return (
    <div className="review-nav">
      <div>
        <button
          type="button"
          id={active === "보관함" ? "rec-back" : "weekly-reflection-back"}
          aria-label={backLabel}
          onClick={back}
        >
          <ArrowLeft size={21} />
        </button>
        <h1>돌아보기</h1>
        {process.env.NEXT_PUBLIC_ANDROID_STORE !== "off" && insights && <button className="in-entry" onClick={insights}><Sparkles size={16}/>상세 분석</button>}
        <button
          aria-label={active === "달력" ? "달력 보는 법" : "돌아보기 안내"}
          onClick={help}
        >
          <Info size={20} />
        </button>
      </div>
      <div role="tablist" aria-label="돌아보기">
        {(
          [
            ["달력", CalendarDays],
            ["습관", ChartNoAxesColumn],
            ["보관함", Archive],
          ] as const
        ).map(([name, Icon], i) => (
          <button
            type="button"
            id={
              name === "달력"
                ? "tab-matrix"
                : name === "습관"
                  ? "cal-review"
                  : "review-vault"
            }
            key={name}
            role="tab"
            aria-selected={name === active}
            tabIndex={name === active ? 0 : -1}
            onClick={() => select(name)}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                event.preventDefault();
                const index = (i + (event.key === "ArrowLeft" ? 2 : 1)) % 3;
                select((["달력", "습관", "보관함"] as const)[index]);
              }
            }}
          >
            <Icon size={16} />
            {name}
            {name === "보관함" && fresh && <i aria-label="새 결산" />}
          </button>
        ))}
      </div>
    </div>
  );
}
