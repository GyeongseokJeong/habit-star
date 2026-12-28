"use client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowLeftRight,
  CalendarDays,
  CircleHelp,
  Crown,
  Link2,
  ListChecks,
  LockKeyhole,
  Sparkles,
  X,
} from "lucide-react";
import type { Habit, History } from "@/lib/habits/domain";
import type { WeeklyBook } from "@/lib/habits/weekly";
import {
  project,
  available,
  validWeeks,
  type WindowData,
  type RecordSeries,
} from "@/lib/insights/records";
import {
  discoveries,
  weekNumber,
  type Seen,
  type Finding,
} from "@/lib/insights/discovery";
import type { Link } from "@/lib/insights/engine";
import { background } from "@/lib/insights/background";
import type { Plus } from "@/lib/insights/plus";
import {
  directPair,
  discoveryAccess,
  storeContent,
  type Shortcut,
} from "@/lib/insights/store";
import type { EffectStore } from "./practice-effect";
import { PlusStore, type StoreTab } from "./plus-store";
import {
  Line,
  Panel,
  HabitReport,
  PairReport,
  RecordProof,
  kind,
} from "./insight-reports";

export type PlanPreview = {
  effects?: EffectStore;
  plus: Plus;
  controls: React.ReactNode;
  checkout: React.ReactNode;
  sample?: (today: string) => {
    habits: Habit[];
    history: History;
    book: WeeklyBook;
  };
};
type Props = {
  preview?: PlanPreview;
  effectStore?: EffectStore;
  history: History;
  habits: Habit[];
  book: WeeklyBook;
  today: string;
  owner: string;
  art: string;
  plus: Plus;
  onClose: () => void;
  limit?: boolean;
  store?: boolean | "effects";
  homeArt?: import("@/lib/constellation/collections").CollectionArtwork;
  count?: number;
};
type Mode = "발견" | "습관별" | "연관성";
type Page = "분석 기준" | "별빛 스토어" | "발견 근거" | "분석 준비 상황" | null;
type Pair = Pick<Link, "a" | "b" | "lag">;
type Preferences = { hidden: string[]; seen: Seen[] };
function read(key: string): Preferences {
  try {
    const x = JSON.parse(localStorage.getItem(key) || "null");
    if (Array.isArray(x?.hidden) && Array.isArray(x?.seen))
      return {
        hidden: x.hidden.filter((s: unknown) => typeof s === "string"),
        seen: x.seen.filter(
          (s: Seen) =>
            typeof s?.key === "string" &&
            Number.isFinite(s.week) &&
            Number.isFinite(s.value),
        ),
      };
  } catch {}
  return { hidden: [], seen: [] };
}
function save(key: string, p: Preferences) {
  try {
    localStorage.setItem(key, JSON.stringify(p));
  } catch {}
}
export { unlocked } from "@/lib/insights/store";
export function Readiness({
  data,
  signals,
  extra,
}: {
  data: WindowData;
  signals: Link[];
  extra: number;
}) {
  const eligible = data.rows.filter(available);
  const sample = eligible[0];
  const ready = eligible.length;
  return (
    <Panel title="지금 확인 가능한 결과">
      {sample && (
        <p>
          {sample.title} ·{" "}
          {sample.rule?.mode === "goal"
            ? "목표를 시작하고 채운 요일"
            : sample.rule
              ? "한도 도달과 초과 기록"
              : "요일별 실천과 복귀 기록"}
          을 살펴볼 수 있어요.
        </p>
      )}
      <Line label="습관별 패턴">
        {ready} / {data.rows.length}개
      </Line>
      <Line label="추천 기준을 통과한 연관성">{signals.length}개</Line>
      <Line label="무료 외 추가 발견">{extra}개</Line>
      <p>
        {!ready && !signals.length
          ? "지금은 기록을 더 모으는 것을 권해요."
          : !signals.length
            ? "지금은 추천할 연관성이 없어요. 두 습관을 직접 골라 비교할 수 있어요."
            : "같은 날의 역순 비교는 한 번만 세요."}
      </p>
      <details>
        <summary>습관별 준비 상황</summary>
        {data.rows.length ? (
          data.rows.map((h) => (
            <Line key={h.id} label={h.title}>
              {available(h)
                ? "분석 가능"
                : h.rule
                  ? (h.rule.mode === "goal" ? "시작 " : "판정 ") +
                    validWeeks(h).filter(
                      (w) => h.rule?.mode === "limit" || w.first >= 0,
                    ).length +
                    "/6주"
                  : "같은 요일 4일 또는 중단 5번 필요"}
            </Line>
          ))
        ) : (
          <p>습관을 먼저 등록해 주세요.</p>
        )}
      </details>
    </Panel>
  );
}
const sky = (art: string) =>
  `linear-gradient(90deg,#11162cf7 4%,#17182ad9 48%,#17182a33),url("${art}")`;
function SelectHabit({
  label,
  rows,
  h,
  change,
}: {
  label: string;
  rows: RecordSeries[];
  h: RecordSeries;
  change: (h: RecordSeries) => void;
}) {
  const [query, search] = useState("");
  const matching = rows.filter((r) =>
    r.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <div className="in-select">
      {rows.length > 8 && (
        <input
          type="search"
          placeholder={label + " 검색"}
          aria-label={label + " 검색"}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
      <label>
        {label}
        <select
          value={h.id}
          onChange={(e) => {
            change(rows.find((r) => r.id === e.target.value)!);
            search("");
          }}
        >
          {!matching.includes(h) && <option value={h.id}>{h.title}</option>}
          {matching.map((r) => (
            <option key={r.id} value={r.id}>
              {r.icon} {r.title} · {kind(r)}
            </option>
          ))}
        </select>
      </label>
      {query && (
        <div>
          {!matching.length
            ? "일치하는 습관이 없어요"
            : matching.slice(0, 6).map((r) => (
                <button
                  key={r.id}
                  onClick={() => {
                    change(r);
                    search("");
                  }}
                >
                  {r.title}
                </button>
              ))}
        </div>
      )}
    </div>
  );
}
function Method() {
  return (
    <>
      <Panel title="분석에 쓰는 기록">
        <p>
          오전 5시부터 하루를 세고 마감된 12주를 살펴봐요. 요일 지정 습관이
          있으면 습관별·연관성 탭에서 24주로 늘릴 수 있어요. 발견은 항상 12주
          기준이에요.
        </p>
        <Line label="요일별 실천율">같은 요일 4일</Line>
        <Line label="복귀율">중단 5번</Line>
        <Line label="주간 패턴">첫 실천 또는 판정 6주</Line>
        <Line label="직접 비교">조건마다 10일</Line>
        <p>
          예정일에 다른 활동이 있으면 빈 체크를 미실천으로 추정해요. 관찰 근거가
          부족한 날, 메모만 쓴 날과 미확인 발생 횟수는 제외해요. 주간 제한
          준수는 확인한 주만 인정해요. 주간 확인이 끝난 날은 메모가 있어도 0회로
          반영해요.
        </p>
      </Panel>
      <Panel title="발견 선정 기준">
        <p>두 비율의 차이는 %p로 표시해요. 60%와 40%의 차이는 20%p예요.</p>
        <p>
          매주 월요일에 최대 3개를 골라요. 같은 발견은 3주 뒤에 다시 보여 주고,
          8%p 이상 바뀌면 더 일찍 보여 줄 수 있어요. 무료로 첫 발견과 근거를
          확인할 수 있어요.
        </p>
        <p>
          연관성은 최소 56일, 조건마다 16일, 전체 차이 15%p 이상일 때 살펴봐요.
          전후반에 각각 같은 방향으로 10%p 이상 차이가 나고, 어느 한 주를
          제외해도 유지돼야 해요.
        </p>
        <p>
          요일별 차이, 연속 기록과 목표 변경도 확인해요. 4주와 6주 단위로 같은
          요일끼리 검정하고 비교한 조합 수를 반영해요. 우연한 결과일 수 있어
          원인이나 미래를 예측하는 데 쓸 수 없어요.
        </p>
      </Panel>
    </>
  );
}

export function Insights(props: Props) {
  const sample = props.preview?.sample;
  const example = useMemo(() => sample?.(props.today), [sample, props.today]);
  return example ? (
    <AnalysisView key="sample" {...props} {...example} owner="qa-example" />
  ) : (
    <AnalysisView key={props.owner} {...props} />
  );
}

function AnalysisView({
  preview,
  effectStore,
  history,
  habits,
  book,
  today,
  owner,
  art,
  plus,
  onClose,
  limit,
  store,
  homeArt,
  count,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, tab] = useState<Mode>("발견"),
    [page, open] = useState<Page>(limit || store ? "별빛 스토어" : null);
  const shopping = page === "별빛 스토어";
  const [storeTab, setStoreTab] = useState<StoreTab>(store === "effects" ? "effects" : "plus");
  const skipAnalysis = shopping && storeTab !== "plus";
  const [shortcut, setShortcut] = useState<Shortcut>();
  const [choosing, choose] = useState(false);
  const [previous, prior] = useState(false),
    [habit, select] = useState(""),
    [choice, pick] = useState<Pair>(),
    [proof, prove] = useState("");
  const [attempt, retry] = useState(0);
  const [wasPaid] = useState(plus.paid);
  const prefsKey = "insights-v12:" + owner;
  const transient = !!preview?.sample;
  const [prefs, setPrefs] = useState<Preferences>(() =>
    transient ? { hidden: [], seen: [] } : read(prefsKey),
  );
  const [expanded, expand] = useState(false);
  const canExtend =
    plus.paid &&
    mode !== "발견" &&
    habits.some(
      (h) => h.repeatDays && h.repeatDays.length > 0 && h.repeatDays.length < 7,
    );
  // A store preview always refers to the current 12 closed weeks. Keep the
  // report's week and range intact when returning without choosing a shortcut.
  const span = !shopping && canExtend && expanded ? 24 : 12;
  const offset = !shopping && previous ? 1 : 0;
  const data = useMemo(
    () => project(history, habits, book, today, span, offset),
    [history, habits, book, today, offset, span],
  );
  const { days, rows } = data;
  const [job, done] = useState<{ data: WindowData; signals: Link[] | null }>();
  useEffect(
    () => skipAnalysis ? undefined :
      background(
        owner,
        rows,
        (signals) => done({ data, signals }),
        () => done({ data, signals: null }),
      ),
    [owner, data, rows, attempt, skipAnalysis],
  );
  const signals = job?.data === data ? job.signals : undefined;
  const pool = useMemo(
    () => (signals ? discoveries(data, signals, prefs.seen) : []),
    [data, signals, prefs.seen],
  );
  const access = useMemo(
    () => discoveryAccess(pool, prefs.hidden),
    [pool, prefs.hidden],
  );
  const shown = plus.paid ? access.paid : access.free;
  const h =
    rows.find((r) => r.id === habit) ?? rows.find((r) => !r.rule) ?? rows[0];
  const direct = useMemo(
    () =>
      shopping && storeTab === "plus" && plus.paid ? (signals?.[0] ?? directPair(rows)) : undefined,
    [shopping, storeTab, plus.paid, signals, rows],
  );
  const requested = choice ?? signals?.[0];
  const a = rows.find((r) => r.id === requested?.a) ?? rows[0];
  const b =
    rows.find((r) => r.id === requested?.b && r !== a) ??
    rows.find((r) => r !== a);
  const lag = requested?.lag ?? 0;
  const selected = shown.find((f) => f.key === proof);
  const find = (id: string) => rows.find((r) => r.id === id)!;
  const madePurchase = plus.paid && !wasPaid;
  const headline = page ?? "상세 분석";
  const week = weekNumber(days[0]);
  useEffect(() => {
    if (limit && plus.paid) onClose();
  }, [limit, plus.paid, onClose]);
  useEffect(() => {
    const el = dialog.current!;
    const origin = document.activeElement;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    return () => {
      el.close();
      document.body.style.overflow = before;
      if (origin instanceof HTMLElement && origin.isConnected)
        origin.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    if (dialog.current) {
      dialog.current.scrollTop = 0;
      dialog.current
        .querySelector<HTMLButtonElement>(".modal-back")
        ?.focus({ preventScroll: true });
    }
  }, [mode, page, previous]);
  useEffect(() => {
    if (transient || !shown.length || previous || mode !== "발견" || page)
      return;
    const stored = read(prefsKey);
    const seen = stored.seen.filter(
      (s) =>
        s.week >= week - 3 &&
        s.week <= week &&
        !(s.week === week && shown.some((f) => f.key === s.key)),
    );
    save(prefsKey, {
      ...stored,
      seen: [
        ...seen,
        ...shown.map(({ key, kind, value }) => ({ key, kind, value, week })),
      ],
    });
  }, [shown, week, prefsKey, previous, mode, page, transient]);
  function hide(key?: string) {
    const hidden = key ? [...prefs.hidden, key] : [];
    setPrefs({ ...prefs, hidden });
    if (!transient) save(prefsKey, { ...read(prefsKey), hidden });
  }
  function visit(id: Shortcut) {
    if (!plus.paid) return;
    setShortcut(id);
    prior(false);
    expand(false);
    pick(id === "pair" ? direct : undefined);
    select(rows.find(available)?.id ?? "");
    tab(id === "week" ? "발견" : id === "single" ? "습관별" : "연관성");
    choose(id === "pair");
    open(null);
  }
  function back() {
    if (shopping && (limit || store)) return onClose();
    if (shopping) setStoreTab("plus");
    if (page) return open(null);
    if (shortcut === "week" && mode !== "발견") return tab("발견");
    if (shortcut) {
      setShortcut(undefined);
      choose(false);
      open("별빛 스토어");
    } else if (mode !== "발견") tab("발견");
    else onClose();
  }
  function go(f: Finding) {
    if (!plus.paid) {
      prove(f.key);
      open("발견 근거");
      return;
    }
    if (f.pair) {
      expand(false);
      pick(f.pair);
      tab("연관성");
    } else {
      expand(false);
      select(f.id);
      tab("습관별");
    }
  }
  const extra = access.extra.length;
  const ready = <Readiness data={data} signals={signals ?? []} extra={extra} />;
  const sparse = !rows.some(available) && !signals?.length && !pool.length;
  const upsell = (
    <button
      className={sparse ? "in-soft" : "in-cta"}
      onClick={() => open("별빛 스토어")}
    >
      <Crown size={17} />
      별하루 플러스 보기
    </button>
  );
  const recommendFirst = shortcut === "link";
  const recommendations = signals && a && b && (
    <details key={String(recommendFirst)} open={recommendFirst}>
      <summary>추천 조합 · {signals.length}개</summary>
      {signals.length ? (
        signals.map((s) => (
          <button
            type="button"
            className="in-option"
            key={JSON.stringify([s.a, s.b, s.lag])}
            onClick={() => {
              pick(s);
              if (recommendFirst) setShortcut("pair");
              dialog.current?.scrollTo(0, 0);
            }}
          >
            {find(s.a).title} → {find(s.b).title} ·{" "}
            {s.lag ? "다음 날" : "같은 날"}
          </button>
        ))
      ) : (
        <p>추천 기준을 통과한 조합이 없어요.</p>
      )}
    </details>
  );
  const pairProof = (pair: Pair) => (
    <>
      <p>
        {find(pair.a).title} → {find(pair.b).title}
      </p>
      <PairReport
        data={data}
        a={find(pair.a)}
        b={find(pair.b)}
        lag={pair.lag}
      />
    </>
  );
  function report() {
    return (
      <div className="in-root">
        <header className="in-top">
          <button className="modal-back" aria-label="뒤로 가기" onClick={back}>
            <ArrowLeft />
          </button>
          <h1>{headline}</h1>
          {page ? (
            <button onClick={onClose} aria-label="상세 분석 닫기">
              <X />
            </button>
          ) : (
            <button aria-label="분석 기준" onClick={() => open("분석 기준")}>
              <CircleHelp size={21} />
            </button>
          )}
        </header>
        {preview?.controls}
        <div className="in-dates">
          <CalendarDays size={16} />
          {span}주 · {days[0].replaceAll("-", ".")} –{" "}
          {days.at(-1)?.slice(5).replace("-", ".")}
          {!page && (
            <button
              type="button"
              aria-label="별빛 스토어"
              onClick={() => open("별빛 스토어")}
            >
              PLUS
            </button>
          )}
        </div>
        {!page && (
          <nav aria-label="상세 분석">
            {(
              [
                ["발견", Sparkles],
                ["습관별", ListChecks],
                ["연관성", Link2],
              ] as const
            ).map(([name, Icon]) => (
              <button
                key={name}
                aria-pressed={name === mode}
                onClick={() => tab(name)}
              >
                <Icon size={17} />
                {name}
                {name !== "발견" && !plus.paid && (
                  <LockKeyhole aria-label="플러스" size={13} />
                )}
              </button>
            ))}
          </nav>
        )}
        {!page && canExtend && (
          <div className="in-between">
            <span>분석 기간</span>
            <button
              aria-pressed={expanded}
              onClick={() => {
                if (a && b && mode === "연관성")
                  pick({ a: a.id, b: b.id, lag });
                expand(!expanded);
              }}
            >
              {expanded ? "12주로 돌아가기" : "24주로 늘려 보기"}
            </button>
          </div>
        )}
        <div className="in-stack" key={String(page) + mode + previous + span}>
          {page === "분석 기준" ? (
            <Method />
          ) : signals === undefined ? (
            <p role="status">기록을 분석하고 있어요…</p>
          ) : signals === null ? (
            <Panel title="기록을 불러오지 못했어요">
              <button
                onClick={() => {
                  done(undefined);
                  retry(attempt + 1);
                }}
              >
                다시 시도
              </button>
            </Panel>
          ) : page === "분석 준비 상황" ? (
            ready
          ) : page === "발견 근거" ? (
            selected ? (
              <>
                <Panel title={selected.title}>
                  <h2>{selected.message}</h2>
                  <p>{selected.detail}</p>
                </Panel>
                {selected.pair ? (
                  pairProof(selected.pair)
                ) : (
                  <RecordProof data={data} h={find(selected.id)} />
                )}
              </>
            ) : (
              <p>기록이 변경됐어요. 발견을 다시 확인해 주세요.</p>
            )
          ) : mode === "발견" ? (
            <>
              <div className="in-between">
                <h3>
                  {previous ? "지난주" : "이번 주"} 발견
                  {plus.paid && shown.length > 0
                    ? " · " + shown.length + "개"
                    : ""}
                </h3>
                <button
                  onClick={() => {
                    prior(!previous);
                    pick(undefined);
                  }}
                >
                  {previous ? "이번 주로" : "지난주 보기"}
                </button>
              </div>
              {madePurchase && !previous && (
                <p role="status">
                  {extra > 0
                    ? "추가 발견 " + extra + "개가 열렸어요."
                    : "습관별 분석과 직접 비교를 이용할 수 있어요."}
                </p>
              )}
              {!shown.length && (
                <section
                  className="in-hero"
                  style={{ backgroundImage: sky(art) }}
                >
                  <b>
                    <Sparkles size={16} /> 별하루
                  </b>
                  <h2>
                    {pool.length
                      ? "발견을 숨겼어요"
                      : "새로운 발견을 기다리고 있어요"}
                  </h2>
                  <p>
                    {pool.length
                      ? "숨긴 발견을 다시 표시할 수 있어요."
                      : rows.some(available)
                        ? "반복되는 결과는 잠시 쉬어가요."
                        : "분석할 기록을 조금 더 모아 볼까요?"}
                  </p>
                  <button
                    onClick={() =>
                      pool.length ? hide() : open("분석 준비 상황")
                    }
                  >
                    {pool.length ? "다시 표시하기" : "준비 상황 보기"}
                  </button>
                </section>
              )}
              {shown.map((f, i) => (
                <section
                  key={f.key}
                  className={i ? "in-panel" : "in-hero"}
                  style={i ? undefined : { backgroundImage: sky(art) }}
                >
                  <div className="in-between">
                    <b>
                      <Sparkles size={16} />
                      {f.kind}
                      {madePurchase &&
                        !previous &&
                        access.extra.includes(f) &&
                        " · 새로 열림"}
                      {!plus.paid && " · 무료 발견"}
                    </b>
                    <button
                      aria-label={f.title + " 발견 숨기기"}
                      onClick={() => hide(f.key)}
                    >
                      <X size={18} />
                    </button>
                  </div>
                  <p>{f.title}</p>
                  <h2>{f.message}</h2>
                  <p>{f.detail}</p>
                  <button onClick={() => go(f)}>
                    {!plus.paid
                      ? "근거 보기"
                      : f.pair
                        ? "비교 결과 보기"
                        : "분석 보기"}
                  </button>
                </section>
              ))}
              {!plus.paid &&
                (sparse ? (
                  <>
                    <p>기록을 더 모은 뒤 분석을 확인해 보세요.</p>
                    {upsell}
                  </>
                ) : (
                  <Panel title="별하루 플러스">
                    {access.extra.map((f) => (
                      <Line key={f.key} label={f.kind}>
                        <LockKeyhole size={14} />
                      </Line>
                    ))}
                    <p>
                      {extra ? "추가 발견 " + extra + "개와 " : ""}습관별 패턴과
                      두 습관의 관계를 살펴보세요.
                    </p>
                    {upsell}
                  </Panel>
                ))}
              <div className="in-between">
                <button onClick={() => open("분석 기준")}>선정 기준</button>
                {!!prefs.hidden.length && (
                  <button onClick={() => hide()}>숨긴 발견 복원</button>
                )}
              </div>
            </>
          ) : !plus.paid ? (
            <>
              <Panel
                title={mode === "습관별" ? "습관별 분석" : "두 습관 직접 비교"}
              >
                <p>
                  {mode === "습관별"
                    ? "다시 시작하는 힘과 주간 목표·제한 패턴을 볼 수 있어요."
                    : "같은 날과 다음 날의 차이를 날짜별 근거와 함께 확인할 수 있어요."}
                </p>
              </Panel>
              {ready}
              {upsell}
              <button onClick={() => tab("발견")}>무료 발견 보기</button>
            </>
          ) : mode === "습관별" ? (
            h ? (
              <>
                <div className="in-segments">
                  {["매일·요일", "주간 목표", "주간 제한"].map((t) => {
                    const first = rows.find((r) => kind(r) === t);
                    return (
                      <button
                        key={t}
                        aria-pressed={kind(h) === t}
                        disabled={!first}
                        onClick={() => first && select(first.id)}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
                <SelectHabit
                  key={kind(h)}
                  label="분석할 습관"
                  rows={rows.filter((r) => kind(r) === kind(h))}
                  h={h}
                  change={(r) => select(r.id)}
                />
                <HabitReport key={h.id} h={h} data={data} />
              </>
            ) : (
              <p>먼저 습관을 등록해 주세요.</p>
            )
          ) : !a || !b ? (
            <p>두 가지 이상 습관을 등록하면 비교할 수 있어요.</p>
          ) : (
            <>
              {recommendFirst && recommendations}
              <div className="in-panel">
                <h3>두 습관 직접 비교</h3>
                <SelectHabit
                  label="기준 습관"
                  rows={rows.filter((r) => r !== b)}
                  h={a}
                  change={(r) => pick({ a: r.id, b: b.id, lag })}
                />
                <button
                  aria-label="두 습관 순서 바꾸기"
                  onClick={() => pick({ a: b.id, b: a.id, lag })}
                >
                  <ArrowLeftRight size={16} />
                  순서 바꾸기
                </button>
                <SelectHabit
                  label="비교 습관"
                  rows={rows.filter((r) => r !== a)}
                  h={b}
                  change={(r) => pick({ a: a.id, b: r.id, lag })}
                />
              </div>
              <div className="in-segments">
                {([0, 1] as const).map((n) => (
                  <button
                    key={n}
                    aria-pressed={lag === n}
                    onClick={() => pick({ a: a.id, b: b.id, lag: n })}
                  >
                    {n ? "다음 날" : "같은 날"}
                  </button>
                ))}
              </div>
              <PairReport
                key={JSON.stringify([a.id, b.id, lag])}
                data={data}
                a={a}
                b={b}
                lag={lag}
              />
              {!recommendFirst && recommendations}
              {choosing && (
                <PairPicker
                  rows={rows.filter((r) => r !== a)}
                  onClose={() => choose(false)}
                  onSelect={(id) => {
                    pick({ a: a.id, b: id, lag });
                    choose(false);
                  }}
                />
              )}
            </>
          )}
        </div>
      </div>
    );
  }
  return (
    <dialog
      ref={dialog}
      className="insights"
      aria-label={headline}
      onClose={(event) => {
        // Repeated platform Back can send a non-cancelable cancel. If the
        // route changed inside this dialog, keep the mounted view modal.
        const el = event.currentTarget;
        if (el.isConnected && !el.open) el.showModal();
      }}
      onCancel={(e) => {
        e.preventDefault();
        back();
      }}
    >
      {shopping ? (
        <PlusStore
          effectStore={effectStore}
          activeTab={storeTab}
          onTabChange={setStoreTab}
          homeArt={homeArt}
          plus={plus}
          preview={preview}
          back={back}
          visit={visit}
          retry={
            signals === null
              ? () => {
                  done(undefined);
                  retry(attempt + 1);
                }
              : undefined
          }
          content={storeContent(
            plus,
            transient ? rows.length : (count ?? rows.length),
            rows,
            access,
            signals,
            !!direct,
          )}
        />
      ) : (
        report()
      )}
    </dialog>
  );
}

function PairPicker({
  rows,
  onClose,
  onSelect,
}: {
  rows: RecordSeries[];
  onClose: () => void;
  onSelect: (id: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, search] = useState("");
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const matches = rows.filter((r) =>
    r.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <dialog
      ref={ref}
      className="store-sheet"
      aria-labelledby="pair-title"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
    >
      <header>
        <h2 id="pair-title">비교할 습관 선택</h2>
        <button
          type="button"
          onClick={onClose}
          className="modal-back"
          aria-label="닫기"
        >
          <X />
        </button>
      </header>
      <div className="in-select">
        <input
          type="search"
          placeholder="습관 검색"
          aria-label="비교할 습관 검색"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {matches.length ? (
        matches.map((r) => (
          <button
            key={r.id}
            type="button"
            className="in-option"
            onClick={() => onSelect(r.id)}
          >
            {r.icon} {r.title} · {kind(r)}
          </button>
        ))
      ) : (
        <p>일치하는 습관이 없어요.</p>
      )}
    </dialog>
  );
}
