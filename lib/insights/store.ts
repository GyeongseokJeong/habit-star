import type { Finding } from "./discovery";
import { MIN_COMPARISON_DAYS, type Link } from "./engine";
import { FREE_HABIT_LIMIT, type Plus } from "./plus";
import { available, type RecordSeries } from "./records";

// Reserve the free slot before hiding. Muting it must never reveal a paid slot.
export function unlocked(pool: Finding[], paid: boolean, hidden: string[]) {
  return pool.slice(0, paid ? 3 : 1).filter((f) => !hidden.includes(f.key));
}
export function discoveryAccess(pool: Finding[], hidden: string[]) {
  const free = unlocked(pool, false, hidden);
  const paid = unlocked(pool, true, hidden);
  const extra = paid.filter((f) => !free.some((g) => g.key === f.key));
  return { free, paid, extra, allHidden: pool.length > 0 && !paid.length };
}

// Look only for sufficient aligned observations, not significance. Do not
// run the statistical engine for every pair on the UI thread.
export function directPair(rows: RecordSeries[]) {
  for (const a of rows) {
    if (
      a.values.filter((x) => x === 1).length < MIN_COMPARISON_DAYS ||
      a.values.filter((x) => x === 0).length < MIN_COMPARISON_DAYS
    )
      continue;
    for (const b of rows) {
      if (a === b) continue;
      for (const lag of [0, 1] as const) {
        const n = [0, 0];
        for (let i = 0; i < a.values.length - lag; i++) {
          const x = a.values[i];
          if (x == null || b.values[i + lag] == null) continue;
          n[x]++;
          if (Math.min(n[0], n[1]) >= MIN_COMPARISON_DAYS)
            return { a: a.id, b: b.id, lag };
        }
      }
    }
  }
}

export type Shortcut = "week" | "single" | "link" | "pair";
type Feature = {
  id: Shortcut | "limit";
  title: string;
  detail: string;
  badge?: string;
};

// The store can be seen outside analysis. Never interpolate arbitrary titles,
// notes, or a combined finding title here. Only render known everyday labels.
function label(row?: RecordSeries) {
  if (row?.title === "아침 산책" || row?.title === "저녁 산책") return "산책";
  if (row?.title === "물 한 잔") return "물 마시기";
  if (row?.title === "책 읽기") return "독서";
  if (row?.title === "주 3일 운동") return "운동";
  return row?.title.match(
    /^(달리기|독서|물 마시기|운동|산책|걷기|스트레칭|명상|일기)(?: \d{1,2}분)?$/u,
  )?.[1];
}
const hasFinal = (word: string) =>
  (word.charCodeAt(word.length - 1) - 0xac00) % 28 !== 0;

function topic(f: Finding, rows: RecordSeries[]) {
  const a = label(rows.find((r) => r.id === f.id));
  if (f.pair) {
    const b = label(rows.find((r) => r.id === f.pair?.b));
    if (!a || !b || a === b) return "두 습관의 관계";
    const particle = hasFinal(a) ? "과 " : "와 ";
    return a + particle + b + "의 관계";
  }
  if (f.kind === "다시 시작하는 힘")
    return (a ? a + (hasFinal(a) ? "을 " : "를 ") : "") + "다시 시작한 시점";
  if (f.kind === "첫 실천 시점" || f.kind === "목표를 채운 시점")
    return "주간 " + (a ? a + " " : "") + "목표 달성 패턴";
  return f.kind;
}

function weeklyPreview(f: Finding, rows: RecordSeries[]) {
  if (!f.pair) {
    const row = rows.find((r) => r.id === f.id);
    const name = label(row);
    return (name ? name + " · " : "") + f.message;
  }
  const a = rows.find((r) => r.id === f.pair?.a);
  const b = rows.find((r) => r.id === f.pair?.b);
  if (
    label(a) === "달리기" &&
    label(b) === "독서" &&
    a?.rule?.mode !== "limit" &&
    b?.rule?.mode !== "limit"
  ) {
    return (
      (f.pair.lag ? "달린 다음 날엔" : "달린 날엔") +
      (f.value > 0 ? " 독서를 더 자주 했어요" : " 독서를 덜 했어요")
    );
  }
  return topic(f, rows) + " · " + f.message;
}

function singleDescription(rows: RecordSeries[]) {
  const types = new Set(rows.map((r) => r.rule?.mode ?? "daily"));
  if (types.size > 1) return "습관별 실천 패턴과 주간 기록";
  if (types.has("goal")) return "첫 실천 시점과 주간 목표 달성률";
  if (types.has("limit")) return "주간 한도에 도달하고 초과한 요일";
  return "잘 지키는 요일과 다시 시작하는 패턴";
}

function comparisonExample(rows: RecordSeries[]) {
  const names = new Set(
    rows.filter((r) => r.rule?.mode !== "limit").map(label),
  );
  if (names.has("산책") && names.has("물 마시기"))
    return "산책한 날에는 물을 더 자주 마셨을까?";
  if (names.has("달리기") && names.has("독서"))
    return "달린 다음 날, 독서를 더 자주 했을까?";
  return rows.some((r) => r.rule?.mode === "limit")
    ? "같은 날과 다음 날의 기록 차이"
    : "같은 날과 다음 날의 실천율 비교";
}

export function storeContent(
  plus: Pick<Plus, "limited" | "paid" | "legacy">,
  count: number,
  rows: RecordSeries[],
  access: ReturnType<typeof discoveryAccess>,
  signals: Link[] | null | undefined,
  comparable = false,
) {
  const ready = rows.filter(available).length;
  const { extra, paid } = access;
  const status =
    signals === undefined
      ? "기록을 분석하고 있어요"
      : signals === null
        ? "분석을 다시 시도해 주세요"
        : "";
  const recommendations = signals?.length ?? 0;
  const first = extra[0] ?? paid[0];
  const caption = plus.paid
    ? "이용 중"
    : plus.limited
      ? "습관 무제한과 맞춤 분석을 한 번에"
      : status ||
        (extra.length > 1
          ? topic(extra[0], rows) + " 등 " + extra.length + "개가 더 있어요"
          : extra.length
            ? "추가 발견 1개 · " + topic(extra[0], rows)
            : recommendations
              ? "추천 습관 조합 " + recommendations + "개를 볼 수 있어요"
              : ready
                ? "습관 " + ready + "개의 실천 패턴을 볼 수 있어요"
                : "분석할 기록을 조금 더 모아 주세요");
  const week: Feature = {
    id: "week",
    title: "이번 주 발견",
    badge: plus.paid && paid.length ? paid.length + "개" : undefined,
    detail: plus.paid
      ? status ||
        (first
          ? weeklyPreview(first, rows)
          : access.allHidden
            ? "숨긴 발견 다시 보기"
            : "아직 새로운 발견이 없어요")
      : "플러스 최대 3개 · 무료 최대 1개",
  };
  const single: Feature = {
    id: "single",
    title: "습관별 분석",
    detail: plus.paid
      ? ready
        ? "습관을 골라 실천 패턴 보기"
        : "분석에 필요한 기록 확인"
      : singleDescription(rows),
  };
  const link: Feature = {
    id: "link",
    title: "습관 연관성",
    detail: plus.paid
      ? status ||
        (recommendations
          ? "추천 습관 조합 " + recommendations + "개 보기"
          : "아직 추천할 조합이 없어요")
      : "습관 사이의 연결을 자동으로 찾아요",
  };
  const pair: Feature = {
    id: "pair",
    title: "두 습관 직접 비교",
    detail: plus.paid
      ? recommendations || comparable
        ? "같은 날과 다음 날의 기록 비교"
        : "비교할 두 습관과 기록이 필요해요"
      : comparisonExample(rows),
  };
  const full = count >= FREE_HABIT_LIMIT;
  const oneLeft = count === FREE_HABIT_LIMIT - 1;
  const allowance = `무료 ${FREE_HABIT_LIMIT}개`;
  const limit: Feature = {
    id: "limit",
    title: "습관 무제한",
    badge: full
      ? `${allowance} 모두 사용`
      : oneLeft
        ? `${allowance} 중 ${count}개 사용`
        : undefined,
    detail: full
      ? `습관을 ${FREE_HABIT_LIMIT + 1}개 이상 등록할 수 있어요`
      : oneLeft
        ? "매일·주간 습관을 원하는 만큼 등록"
        : `플러스 무제한 · ${allowance}`,
  };
  return {
    caption,
    features: plus.paid
      ? [week, single, link, pair]
      : plus.limited
        ? [limit, week, single, link, pair]
        : [link, pair, week, single],
  };
}

export function purchaseLabel(p: Plus) {
  if (p.checking || p.busy) return "구매 내역 확인 중…";
  if (p.playState === "pending") return "결제 승인 대기 중";
  if (p.playState === "unavailable") return "Google Play 연결을 확인해 주세요";
  if (p.playState === "invalid") return "구매 정보 확인 필요";
  if (p.canBuy && p.price?.trim()) return p.price + "에 플러스 구매하기";
  if (p.playState === "ready" && !p.price?.trim())
    return "Google Play 가격 확인 중…";
  return "플러스 출시 준비 중";
}
