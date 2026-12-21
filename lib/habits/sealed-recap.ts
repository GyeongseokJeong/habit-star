// v1 is a read model over immutable record-day inputs. Never join a saved
// report to live habit definitions, card selection, or mutable calendar rows.
import { calculateConstellationGrowth } from "../constellation/growth";
import { calendarGrowth } from "../constellation/calendar-growth";
import { calendarSummary, type CalendarChoice } from "./calendar-summary";
import { entityKey, validDay, view, type History, type Entity } from "./domain";
import { actualPracticeHistory } from "./practice-statistics";
import { addCalendarDays } from "./record-day";
import type { State } from "./repository";
import { WeeklyBook } from "./weekly";
import catalog from "../constellation/recap-art-v1.json";

export type SealedRow = CalendarChoice & { days: number; count: number };
type Art = ReturnType<typeof calendarGrowth>["items"][number] & {
  assetHash: string;
};
export type Report = {
  period: string;
  version: 1;
  zone: string;
  baseline: boolean;
  days: number;
  total: number;
  points: number;
  rows: SealedRow[];
  items: Art[];
  months?: { month: string; days: number; points: number; total: number }[];
};
export type Archive = {
  owner: string;
  canonical?: boolean;
  boundary: string;
  reports: Record<string, Report>;
};
type Day = {
  date: string;
  data: Entity["data"];
  entries: Record<string, Entity["data"]>;
};
type Seal = {
  period: string;
  zone: string;
  baseline: boolean;
  source: { owned?: string[]; days?: Day[]; months?: string[] };
};
export type SealBatch = {
  owner: string;
  version: number;
  boundary: string;
  batch: Seal[];
};
export const boundaryFor = (day: string) =>
  addCalendarDays(day, -1).slice(0, 7) + "-01";
export const closesOn = (period: string) =>
  period.length === 4
    ? String(Number(period) + 1) + "-01-02"
    : addCalendarDays(period + "-01", 32).slice(0, 7) + "-02";
function ordered(rows: SealedRow[]) {
  return rows.sort(
    (a, b) => b.days - a.days || b.count - a.count || a.id.localeCompare(b.id),
  );
}
function yearReport(
  period: string,
  reports: Archive["reports"],
  zone: string,
  baseline: boolean,
): Report {
  const rows = new Map<string, SealedRow>(),
    items = new Map<string, Art>();
  let days = 0,
    total = 0,
    points = 0;
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = period + "-" + String(i + 1).padStart(2, "0");
    const r = reports[month];
    if (!r) return { month, days: 0, points: 0, total: 0 };
    days += r.days;
    total += r.total;
    points += r.points;
    for (const row of r.rows) {
      const key = row.kind + ":" + row.id,
        prior = rows.get(key);
      rows.set(key, {
        ...row,
        count: row.count + (prior?.count ?? 0),
        days: row.days + (prior?.days ?? 0),
      });
    }
    for (const a of r.items) {
      const prior = items.get(a.id);
      items.set(a.id, {
        ...a,
        before: prior?.before ?? a.before,
        points: a.points + (prior?.points ?? 0),
        ranges: [...(prior?.ranges ?? []), ...a.ranges],
      });
    }
    return { month, days: r.days, points: r.points, total: r.total };
  });
  return {
    period,
    version: 1,
    zone,
    baseline,
    days,
    total,
    points,
    months,
    rows: ordered([...rows.values()]),
    items: [...items.values()].sort(
      (a, b) =>
        b.points - a.points ||
        b.art.stage - b.before - (a.art.stage - a.before) ||
        b.ranges.at(-1)!.to.localeCompare(a.ranges.at(-1)!.to) ||
        a.id.localeCompare(b.id),
    ),
  };
}
function project(
  state: State,
  owner: string,
  boundary: string,
  seals: Seal[],
  prior?: Archive,
): Archive {
  const reports = { ...prior?.reports };
  const groups = new Map<string, Entity[]>();
  for (const e of Object.values(state.entities)) {
    if (e.deleted || !e.day || e.day >= boundary) continue;
    const rows = groups.get(e.day) ?? [];
    rows.push(e);
    groups.set(e.day, rows);
  }
  const history: History = {};
  for (const [d, entities] of groups) history[d] = view(entities, d);
  const actual = actualPracticeHistory(history, state);
  const book = new WeeklyBook(state);
  const growth = calculateConstellationGrowth({
    day: boundary,
    habits: [],
    state,
    history,
  });
  for (const { period, zone, baseline, source } of seals) {
    if (period.length !== 7 || reports[period]) continue;
    const stats = calendarSummary(actual, book, period, boundary);
    const { points, items } = calendarGrowth(
      {
        ...state,
        collectionOwnedIds: source.owned ?? state.collectionOwnedIds,
      },
      growth,
      period,
      boundary,
    );
    if (!stats.total && !points) continue;
    reports[period] = {
      period,
      version: 1,
      zone,
      baseline,
      days: stats.days,
      total: stats.total,
      points,
      rows: ordered(
        stats.list.map(({ id, title, icon, kind, count, days }) => ({
          id,
          title,
          icon,
          kind,
          count,
          days: days.size,
        })),
      ),
      items: items.map((item) => {
        const c = catalog.collections.find((c) => c.id === item.id);
        const image = c?.stages.find((s) => s.stage === item.art.stage)?.home;
        if (!c || !image) throw Error("recap_art");
        return {
          ...item,
          label: c.label,
          assetHash: image.sha256,
          art: {
            ...item.art,
            homeSrc: "/" + image.path,
            homeWidth: image.width,
            homeHeight: image.height,
          },
        };
      }),
    };
  }
  for (const { period, zone, baseline } of seals) {
    if (period.length !== 4 || reports[period]) continue;
    const year = yearReport(period, reports, zone, baseline);
    if (year.total || year.points) reports[period] = year;
  }
  return { boundary, owner, reports };
}
// Called in the same IndexedDB transaction as the guest mutation, before it.
export function sealGuest(state: State, day: string) {
  const boundary = boundaryFor(day);
  const prior = state.recapV1?.owner === "guest" ? state.recapV1 : undefined;
  if (prior && prior.boundary >= boundary) return;
  const periods = new Set<string>();
  for (const e of Object.values(state.entities)) {
    if (e.kind !== "days" || e.deleted || e.day >= boundary) continue;
    if (!prior || e.day >= prior.boundary) periods.add(e.day.slice(0, 7));
    if (
      e.day.slice(0, 4) < boundary.slice(0, 4) &&
      !prior?.reports[e.day.slice(0, 4)]
    )
      periods.add(e.day.slice(0, 4));
  }
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  state.recapV1 = periods.size
    ? project(
        state,
        "guest",
        boundary,
        [...periods].map((period) => ({
          period,
          zone,
          baseline: !prior,
          source: {},
        })),
        prior,
      )
    : { owner: "guest", boundary, reports: prior?.reports ?? {} };
}

// A server page is never combined with offline edits. Publish the entire
// authenticated prefix atomically, only after all pages have been verified.
export async function readMemberArchive(
  owner: string,
  read: (after: string) => Promise<SealBatch>,
  prior?: Archive,
) {
  const seals: Seal[] = [];
  let after = "",
    boundary = "";
  for (;;) {
    const page = await read(after);
    if (
      page.owner !== owner ||
      page.version !== 1 ||
      !/^\d{4}-\d{2}-01$/.test(page.boundary) ||
      (boundary && page.boundary !== boundary)
    )
      throw Error("recap_scope");
    boundary = page.boundary;
    for (const seal of page.batch) {
      if (
        seal.period <= after ||
        !/^\d{4}(-\d{2})?$/.test(seal.period) ||
        closesOn(seal.period) > addCalendarDays(boundary, 1)
      )
        throw Error("recap_order");
      after = seal.period;
      seals.push(seal);
    }
    if (page.batch.length < 6) break;
  }
  for (const seal of seals) {
    if (seal.period.length === 4) {
      const expected = seals
        .filter((s) => s.period.startsWith(seal.period + "-"))
        .map((s) => s.period);
      if (JSON.stringify(expected) !== JSON.stringify(seal.source.months))
        throw Error("recap_manifest");
    } else if (!Array.isArray(seal.source.days)) throw Error("recap_month");
  }
  const state: State = {
    entities: {},
    timezone: "UTC",
    outbox: [],
    conflicts: [],
    cursor: 0,
  };
  for (const { source, period } of seals) {
    for (const { date, data, entries } of source.days ?? []) {
      if (!validDay(date) || !date.startsWith(period + "-"))
        throw Error("recap_date");
      function add(kind: Entity["kind"], id: string, data: Entity["data"]) {
        const key = entityKey(kind, id, date);
        state.entities[key] = {
          key,
          id,
          day: date,
          data,
          kind,
          version: 1,
          deleted: false,
        };
      }
      add("days", date, data);
      for (const [id, entry] of Object.entries(entries))
        add("habit_entries", id, entry);
    }
  }
  return project(
    state,
    owner,
    boundary,
    seals,
    prior?.owner === owner ? prior : undefined,
  );
}

// Only guest backups may carry a local archive. Never take an arbitrary URL
// or an account entitlement from a user-selected file.
export function restoreGuestArchive(archive: Archive): Archive {
  return verifiedArchive(archive, "guest");
}
function verifiedArchive(archive: Archive, owner: string): Archive {
  const invalid = () => {
    throw Error("결산 보관 정보가 올바르지 않아요.");
  };
  const count = (n: number) => Number.isSafeInteger(n) && n >= 0;
  if (
    archive?.owner !== owner ||
    !validDay(archive.boundary) ||
    !archive.boundary.endsWith("-01") ||
    !archive.reports ||
    Array.isArray(archive.reports) ||
    typeof archive.reports !== "object"
  )
    return invalid();
  const reports: Archive["reports"] = {};
  for (const [period, r] of Object.entries(archive.reports)) {
    if (
      !/^\d{4}(-(?:0[1-9]|1[0-2]))?$/.test(period) ||
      r?.version !== 1 ||
      period !== r.period ||
      typeof r.zone !== "string" ||
      typeof r.baseline !== "boolean" ||
      closesOn(period) > addCalendarDays(archive.boundary, 1)
    )
      return invalid();
    const year = period.length === 4;
    if (
      year &&
      (!Array.isArray(r.months) ||
        r.months.length !== 12 ||
        r.months.some(
          (m, i) =>
            !m ||
            m.month !== period + "-" + String(i + 1).padStart(2, "0") ||
            ![m.days, m.total, m.points].every(count),
        ))
    )
      return invalid();

    if (
      (!year && r.months !== undefined) ||
      ![r.days, r.total, r.points].every(count) ||
      r.days > (year ? 366 : 31) ||
      !Array.isArray(r.rows) ||
      !Array.isArray(r.items)
    )
      return invalid();
    for (const row of r.rows) {
      if (
        !row ||
        ![row.id, row.title, row.icon].every((v) => typeof v === "string") ||
        !count(row.count) ||
        !count(row.days) ||
        !["daily", "goal", "limit"].includes(row.kind)
      )
        return invalid();
    }
    for (const item of r.items) {
      const c = catalog.collections.find((c) => c.id === item?.id);
      const home = c?.stages.find((s) => s.stage === item.art?.stage)?.home;
      if (
        !home ||
        item.label !== c?.label ||
        home.sha256 !== item.assetHash ||
        item.art.homeSrc !== "/" + home.path ||
        ![item.before, item.points, item.remaining].every(count) ||
        !Array.isArray(item.ranges) ||
        !item.ranges.length ||
        item.ranges.some(
          (x) =>
            !x ||
            !validDay(x.from) ||
            !validDay(x.to) ||
            !x.from.startsWith(period) ||
            !x.to.startsWith(period),
        )
      )
        return invalid();
    }
    reports[period] = r;
  }
  return { owner, boundary: archive.boundary, reports };
}

type Stored = Report | { empty: true };
export type ReportPage = {
  owner: string;
  boundary: string;
  batch: { period: string; report: Stored | null }[];
};
export type ReportArgs = {
  p_after: string;
  p_boundary?: string;
  p_write?: Record<string, Stored>;
};

// Reinstalls read final totals and artwork directly. Only missing documents
// require the immutable input stream. Retry partial writes safely and use
// the server winner (never a competing device's local proposal).
export async function syncReports(
  owner: string,
  read: (args: ReportArgs) => Promise<ReportPage>,
  inputs: (after: string) => Promise<SealBatch>,
  prior?: Archive,
): Promise<Archive> {
  let after = "",
    boundary = "",
    built: Archive | undefined;
  const reports: Archive["reports"] = {};
  const years = new Map<string, Seal>();
  const pending: { cursor: string; page: ReportPage; periods: string[] }[] = [];
  async function save(
    cursor: string,
    page: ReportPage,
    p_write: Record<string, Stored>,
  ) {
    const saved = await read({
      p_after: cursor,
      p_boundary: boundary,
      p_write,
    });
    if (
      saved.owner !== owner ||
      saved.boundary !== boundary ||
      saved.batch.length !== page.batch.length ||
      saved.batch.some((s, i) => s.period !== page.batch[i].period)
    )
      throw Error("recap_stale");
    return saved;
  }
  function accept(period: string, report: Stored | null) {
    if (!report) throw Error("recap_missing");
    if ("empty" in report) {
      if (report.empty !== true || Object.keys(report).length !== 1)
        throw Error("recap_invalid");
    } else reports[period] = report;
  }
  for (;;) {
    const cursor = after;
    let page = await read({ p_after: cursor });
    if (
      page.owner !== owner ||
      !validDay(page.boundary) ||
      (boundary && boundary !== page.boundary)
    )
      throw Error("recap_scope");
    boundary = page.boundary;
    for (const { period } of page.batch) {
      if (period <= after || !/^\d{4}(-\d{2})?$/.test(period))
        throw Error("recap_order");
      after = period;
    }
    const missing = page.batch.filter((r) => r.report === null);
    if (missing.length) {
      built ??= await readMemberArchive(
        owner,
        async (key) => {
          const data = await inputs(key);
          for (const s of data.batch)
            if (s.period.length === 4) years.set(s.period, s);
          return data;
        },
        prior,
      );
      if (built.boundary !== boundary) throw Error("recap_boundary");
      const months = missing.filter((s) => s.period.length === 7);
      if (months.length)
        page = await save(
          cursor,
          page,
          Object.fromEntries(
            months.map(({ period }) => [
              period,
              built!.reports[period] ?? { empty: true },
            ]),
          ),
        );
    }
    const periods: string[] = [];
    for (const { period, report } of page.batch) {
      if (!report && period.length === 4) periods.push(period);
      else accept(period, report);
    }
    if (periods.length) pending.push({ cursor, page, periods });
    if (page.batch.length < 6) break;
  }
  // Lexical pagination puts the year before its months. Sum only winners
  // returned by the server, including months on later pages and empty seals.
  verifiedArchive({ owner, boundary, reports }, owner);
  for (const { cursor, page, periods } of pending) {
    const write: Record<string, Stored> = {};
    for (const period of periods) {
      const meta = years.get(period);
      if (!meta) throw Error("recap_manifest");
      const year = yearReport(period, reports, meta.zone, meta.baseline);
      write[period] = year.total || year.points ? year : { empty: true };
    }
    const saved = await save(cursor, page, write);
    for (const { period, report } of saved.batch)
      if (period in write) accept(period, report);
  }
  return {
    ...verifiedArchive({ owner, boundary, reports }, owner),
    canonical: true,
  };
}
