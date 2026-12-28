import React, { type ReactNode } from "react";
import {
  activityCounts,
  compare,
  gapText,
  percent,
  MIN_COMPARISON_DAYS,
  type Comparison,
} from "@/lib/insights/engine";
import {
  type WindowData,
  type RecordSeries,
  type Period,
  validWeeks,
  won,
  recovery,
  weekdays,
  statuses,
} from "@/lib/insights/records";

const dow = "월화수목금토일";
const fmt = (n: number, d: number) => (d ? percent(n / d) + "%" : "—");
const short = (s: string) => s.slice(5).replace("-", ".");
export const verb = (h: RecordSeries) =>
  h.rule?.mode === "limit" ? "발생" : "실천";
export const kind = (h: RecordSeries) =>
  !h.rule ? "매일·요일" : h.rule.mode === "limit" ? "주간 제한" : "주간 목표";
export function Line({
  label,
  children,
}: {
  label: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="in-line">
      <span>{label}</span>
      <strong>{children}</strong>
    </div>
  );
}
export function Panel({
  title,
  children,
}: {
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="in-panel">
      <h3>{title}</h3>
      {children}
    </section>
  );
}
function Rate({
  name,
  n,
  y,
  min = 3,
  unit = "일",
}: {
  name: string;
  n: number;
  y: number;
  min?: number;
  unit?: string;
}) {
  return (
    <div className="in-rate">
      <Line label={name}>
        {y}/{n}
        {unit} · {n >= min ? fmt(y, n) : "기록 부족"}
      </Line>
      {n >= min && (
        <div aria-hidden="true">
          <i style={{ width: fmt(y, n) }} />
        </div>
      )}
    </div>
  );
}

export function RecordProof({
  data,
  h,
}: {
  data: WindowData;
  h: RecordSeries;
}) {
  const cases = h.rule ? [] : recovery(h);
  return (
    <>
      {h.rule && (
        <details>
          <summary>주별 판정 · {h.periods.length}주</summary>
          {h.periods.map((w) => (
            <Line
              label={
                short(w.start) +
                " 주 · " +
                w.total +
                (w.rule.once ? "일" : "회") +
                " / " +
                w.rule.n
              }
              key={w.start}
            >
              {statuses[w.status] ?? "미확인"}
              {!w.valid && " · 제외"}
              {w.valid &&
                w.rule.mode === "goal" &&
                w.first >= 0 &&
                " · " + dow[w.first] + " 시작"}
              {w.valid && w.hit >= 0 && " · " + dow[w.hit] + " 도달"}
              {w.valid &&
                w.over >= 0 &&
                w.rule.mode === "limit" &&
                " · " + dow[w.over] + " 초과"}
            </Line>
          ))}
          <p>
            이전 규칙과 판정이 끝나지 않은 주, 적응 면제 주는 주간 비교에서
            제외해요.
          </p>
        </details>
      )}
      {cases.length > 0 && (
        <details>
          <summary>중단 기록 · {cases.length}번</summary>
          {cases.map((c) => (
            <Line key={c.start} label={data.days[c.start]}>
              {c.fast
                ? "다음 예정일 복귀"
                : c.elapsed
                  ? c.elapsed + "일 후 복귀"
                  : "복귀 미확인"}
            </Line>
          ))}
        </details>
      )}
      <details>
        <summary>
          날짜별 근거 · {h.values.filter((x) => x != null).length}일 확인
        </summary>
        {data.days.map((day, i) => (
          <Line key={day} label={day + " " + dow[i % 7]}>
            {h.notes[i]}
            {h.values[i] == null ? " · 제외" : ""}
          </Line>
        ))}
      </details>
    </>
  );
}

export function longest(h: RecordSeries) {
  let run = 0,
    best = 0;
  h.values.forEach((v, i) => {
    if (h.notes[i] === "예정 없음") return;
    run = v === 1 ? run + 1 : 0;
    best = Math.max(best, run);
  });
  return best;
}
function Daily({ h }: { h: RecordSeries }) {
  const days = h.values.filter((x) => x != null),
    wins = days.filter(Boolean).length,
    perfect = days.length > 0 && wins === days.length;
  const cases = recovery(h),
    fast = cases.filter((x) => x.fast).length;
  const groups = [
    cases.filter((c) => c.start < h.values.length / 2),
    cases.filter((c) => c.start >= h.values.length / 2),
  ];
  return (
    <>
      <Panel title={perfect ? "꾸준한 실천" : "다시 시작하는 힘"}>
        <h2>
          {!days.length
            ? "아직 확인할 기록이 없어요"
            : perfect
              ? `확인한 ${wins}일 모두 실천했어요`
              : cases.length >= 5
                ? `쉰 ${cases.length}번 중 ${fast}번 바로 복귀했어요`
                : `확인한 ${days.length}일 중 ${wins}일 실천했어요`}
        </h2>
        {perfect ? (
          <>
            <Line label="기록이 있는 주">
              {
                new Set(
                  h.values.flatMap((v, i) =>
                    v === 1 ? [Math.floor(i / 7)] : [],
                  ),
                ).size
              }
              주
            </Line>
            <Line label="가장 긴 예정일 연속 실천">{longest(h)}일</Line>
            <p>
              예정이 없는 날은 건너뛰고, 확인하지 못한 날은 연속 기록을 끊어요.
              관찰된 중단이 없어 복귀율은 생략했어요.
            </p>
          </>
        ) : cases.length >= 5 ? (
          <div className="in-flex">
            <div
              className="in-ring"
              style={{
                background: `conic-gradient(var(--gold) ${fmt(fast, cases.length)}, var(--line) 0)`,
              }}
            >
              <b>{fmt(fast, cases.length)}</b>
            </div>
            <div>
              <Line label="다음 예정일 복귀">{fast}번</Line>
              <Line label="두 번 이상 쉼">{cases.length - fast}번</Line>
            </div>
          </div>
        ) : (
          <p>
            다음 예정일까지 확인한 중단 사례가 {cases.length}번이에요. 5번부터
            복귀율을 표시해요.
          </p>
        )}
      </Panel>
      {cases.length >= 5 && (
        <Panel title="복귀 속도의 변화">
          {groups.map((g, i) => {
            const observed = g.filter((c) => c.elapsed != null);
            return (
              <div key={i}>
                <Rate
                  name={(i ? "후반 " : "전반 ") + h.values.length / 14 + "주"}
                  n={g.length}
                  y={g.filter((c) => c.fast).length}
                  unit="번"
                />
                {observed.length >= 3 && (
                  <p>
                    복귀가 확인된 {observed.length}번의 평균은{" "}
                    {(
                      observed.reduce((n, c) => n + c.elapsed!, 0) /
                      observed.length
                    ).toFixed(1)}
                    일이에요.
                  </p>
                )}
              </div>
            );
          })}
          <p>중단이 시작된 날을 기준으로 나눴어요.</p>
        </Panel>
      )}
      <Panel title="요일별 실천율">
        {weekdays(h).map(
          (g, i) =>
            g.total > 0 && (
              <Rate
                key={i}
                name={dow[i] + "요일"}
                n={g.total}
                y={g.done}
                min={4}
              />
            ),
        )}
        <p>
          같은 요일에 기록이 4일 이상일 때 비교해요. 기록 여부를 판단하기 어려운
          날은 뺐어요.
        </p>
      </Panel>
    </>
  );
}
function Distribution({
  title,
  periods,
  get,
}: {
  title: string;
  periods: Period[];
  get: (p: Period) => number;
}) {
  const known = periods.filter((p) => get(p) >= 0);
  if (!known.length) return null;
  return (
    <Panel title={title}>
      {Array.from(dow, (day, i) => {
        const n = known.filter((p) => get(p) === i).length;
        return n ? (
          <Rate key={i} name={day + "요일"} n={known.length} y={n} unit="주" />
        ) : null;
      })}
      <p>시점을 확인한 {known.length}주 기준이에요.</p>
    </Panel>
  );
}
function Weekly({ h }: { h: RecordSeries }) {
  const weeks = validWeeks(h),
    n = weeks.length,
    wins = weeks.filter(won).length;
  const limit = h.rule!.mode === "limit",
    unit = h.rule!.once ? "일" : "회",
    perfect = n > 0 && wins === n;
  const started = weeks.filter((w) => w.first >= 0);
  const known = weeks.filter((w) => w.hit >= 0),
    over = weeks.filter((w) => w.status === "over");
  const eligible = limit ? n : started.length;
  const labels = limit
    ? ["월~수", "목·금", "토·일"]
    : ["월·화", "수·목", "금~일"];
  return (
    <>
      <Panel title={limit ? "주간 제한" : "첫 실천과 목표 달성"}>
        <h2>
          {!n
            ? "아직 판정이 끝난 주가 없어요"
            : perfect
              ? `${n}주 모두 ${limit ? "한도를 지켰어요" : "목표를 달성했어요"}`
              : `${n}주 중 ${limit ? over.length + "주 한도 초과" : wins + "주 목표 달성"}`}
        </h2>
        <Line label={limit ? "준수 확인" : "목표 달성"}>{wins}주</Line>
        {limit ? (
          <>
            <Line label="한도보다 적은 주">
              {weeks.filter((w) => w.total < w.rule.n).length}주
            </Line>
            <Line label="초과">{over.length}주</Line>
            <Line label="미확인·확인 대기">
              {
                h.periods.filter((w) =>
                  ["pending", "unconfirmed"].includes(w.status),
                ).length
              }
              주
            </Line>
            <p>이미 한도를 넘긴 주는 미확인 날짜가 남아 있어도 초과로 세요.</p>
          </>
        ) : (
          <>
            <Line label={"1" + unit + " 부족"}>
              {weeks.filter((w) => w.total === w.rule.n - 1).length}주
            </Line>
            <Line label={"2" + unit + " 이상 부족"}>
              {weeks.filter((w) => w.total < w.rule.n - 1).length}주
            </Line>
            <Line label="미시작">{n - started.length}주</Line>
            <p>
              시작하지 않은 주는 부족한 횟수에 포함하고 시점 비교에서는
              제외해요.
            </p>
          </>
        )}
      </Panel>
      {eligible < 6 ? (
        <Panel title="패턴을 확인하려면">
          <p>
            {limit ? "판정이 끝난 주" : "실천을 시작한 주"}가 {6 - eligible}주
            더 필요해요.
          </p>
        </Panel>
      ) : (
        <>
          {perfect && !limit && known.length >= 6 && (
            <Panel title="꾸준히 이어온 방법">
              <Line label="금요일까지 달성">
                {known.filter((w) => w.hit <= 4).length}/{known.length}주
              </Line>
              <Line label="목표를 채우기까지 평균">
                {(
                  known.reduce((n, w) => n + w.hit + 1, 0) / known.length
                ).toFixed(1)}
                일
              </Line>
              <p>월요일을 첫날로 계산해요.</p>
            </Panel>
          )}
          {(!perfect || limit) && (
            <Panel
              title={
                limit ? "한도 도달 시점별 초과율" : "첫 실천 시점별 달성률"
              }
            >
              {limit && !known.length ? (
                <p>
                  {weeks.every((w) => w.total === 0)
                    ? "확인한 주에 발생 기록이 없어요."
                    : "한도에 도달한 시점을 확인할 수 없어요."}
                </p>
              ) : (
                labels.map((name, i) => {
                  const g = (limit ? known : started).filter(
                    (w) =>
                      (limit
                        ? w.hit <= 2
                          ? 0
                          : w.hit <= 4
                            ? 1
                            : 2
                        : w.first <= 1
                          ? 0
                          : w.first <= 3
                            ? 1
                            : 2) === i,
                  );
                  return (
                    <Rate
                      key={name}
                      name={name}
                      n={g.length}
                      y={g.filter((w) => (limit ? !won(w) : won(w))).length}
                      unit="주"
                    />
                  );
                })
              )}
              <p>
                같은 구간에 3주 이상 있어야 비율을 표시해요. 시점이 불분명한
                주는 제외했어요.
              </p>
            </Panel>
          )}
          {!limit && (
            <Distribution
              title="첫 실천 요일"
              periods={started}
              get={(w) => w.first}
            />
          )}
          <Distribution
            title={limit ? "한도에 도달한 날" : "목표를 채운 날"}
            periods={known}
            get={(w) => w.hit}
          />
          {limit && (
            <Distribution
              title="기록상 한도를 넘긴 날"
              periods={over}
              get={(w) => w.over}
            />
          )}
        </>
      )}
    </>
  );
}
export function HabitReport({
  h,
  data,
}: {
  h: RecordSeries;
  data: WindowData;
}) {
  return (
    <>
      <p>
        {kind(h)}
        {h.rule &&
          ` · 주 ${h.rule.n}${h.rule.once ? "일" : "회"} ${h.rule.mode === "limit" ? "이하" : "이상"}`}
      </p>
      {h.changed && <p>조건이 바뀌어 이전 규칙의 기록을 제외했어요.</p>}
      {h.rule ? <Weekly h={h} /> : <Daily h={h} />}
      <RecordProof data={data} h={h} />
    </>
  );
}

const verdict: Record<Comparison["decision"], string> = {
  insufficient: "두 조건에 각각 " + MIN_COMPARISON_DAYS + "일 이상 필요해요",
  constant: "비교 대상의 결과가 모두 같아요",
  weekday: "요일을 맞추면 차이가 작아져요",
  uncertain: "반복되는 차이가 뚜렷하지 않아요",
  coverage: "비교 근거가 충분하지 않아 추천을 보류했어요",
  serial: "연속된 기록의 영향이 커요",
  linked: "반복되는 차이가 관찰됐어요",
};
export function PairReport({
  data,
  a,
  b,
  lag,
}: {
  data: WindowData;
  a: RecordSeries;
  b: RecordSeries;
  lag: 0 | 1;
}) {
  const p = compare(a, b, lag, data.rows.length, activityCounts(data.rows));
  const show = p.min >= MIN_COMPARISON_DAYS && p.diff !== null;
  const term = verb(a),
    target = verb(b);
  return (
    <>
      <Panel
        title={(lag ? "다음 날 " : "같은 날 ") + b.title + " " + target + "률"}
      >
        <h2>{verdict[p.decision]}</h2>
        {show && (
          <p>
            {a.title} {term} 기록이 있는 날은 없는 날보다{" "}
            {lag ? "다음 날" : "같은 날"} {target}률이{" "}
            {p.diff === 0 ? "같았어요" : gapText(p.diff!)}.
          </p>
        )}
        {[1, 0].map((k) => (
          <Rate
            key={k}
            name={term + " 기록 " + (k ? "있음" : "없음")}
            n={p.n[k]}
            y={p.y[k]}
            min={show ? 10 : Infinity}
          />
        ))}
        <p>
          함께 나타난 패턴만 보여줘요. 한 습관이 다른 습관의 원인이라는 뜻은
          아니에요.
        </p>
      </Panel>
      <details>
        <summary>분석 근거 · {p.pairs.length}일 비교</summary>
        <Line label="제외한 기준일">{data.days.length - p.pairs.length}일</Line>
        {show && (
          <>
            <Line label="전체 차이">{gapText(p.diff!)}</Line>
            <Line label={"요일 보정 · " + p.common + "일"}>
              {p.adjusted == null || p.common < 10
                ? "기록 부족"
                : gapText(p.adjusted)}
            </Line>
            {p.halves.map((g, i) => (
              <Line
                key={i}
                label={(i ? "후반 " : "전반 ") + data.days.length / 14 + "주"}
              >
                {g.min >= 4 && g.diff != null ? gapText(g.diff) : "기록 부족"}
              </Line>
            ))}
            {p.groups.map((g, i) => (
              <Line
                key={i}
                label={dow[i] + "요일 · " + (g.n[0] + g.n[1]) + "일"}
              >
                {g.min >= 2 && g.diff != null ? gapText(g.diff) : "기록 부족"}
              </Line>
            ))}
            <p>
              두 조건이 모두 있는 요일의 차이를 비교 일수로 가중 평균해요.
              차이는 반올림 전에 계산해요.
            </p>
          </>
        )}
        {!!p.unsupported && (
          <p>
            다른 습관의 기록만으로 미실천을 추정한 {p.unsupported}일이 있어 자동
            추천에서 제외했어요.
          </p>
        )}
        <p>
          자동 추천은 최소 56일, 조건별 16일, 15%p 이상 차이가 있어야 해요.
          요일과 기간, 특정 주의 영향, 연속성, 여러 조합을 함께 비교할 때 생기는
          우연도 점검해요.
        </p>
      </details>
      <details>
        <summary>비교한 날짜와 제외 사유</summary>
        {data.days.map((day, i) => (
          <Line
            key={day}
            label={
              short(day) +
              (lag && data.days[i + 1] ? " → " + short(data.days[i + 1]) : "")
            }
          >
            {a.notes[i]} / {b.notes[i + lag] ?? "기간 밖"}
            {a.values[i] == null || b.values[i + lag] == null ? " · 제외" : ""}
          </Line>
        ))}
      </details>
    </>
  );
}
