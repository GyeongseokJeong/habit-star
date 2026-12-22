import { useState } from "react";
import { ImageIcon } from "lucide-react";
import { getConstellationStage } from "@/lib/constellation/art";
import {
  collectionArt,
  resolveCollection,
} from "@/lib/constellation/collections";
import { CalendarShare } from "./calendar-share";
import { RecapHero, YearChart, recapCardData } from "./recap-page";
import { RecapCache } from "./use-recap-card";

// One sample collection starting in January. The chart, hero and PNG share
// the same month totals, including accumulated points at each month end.
const months = [
  [17, 61, 42],
  [13, 43, 31],
  [16, 57, 39],
  [18, 65, 45],
  [14, 48, 34],
  [19, 67, 46],
  [12, 42, 28],
  [16, 55, 38],
  [18, 64, 44],
  [21, 74, 51],
  [15, 53, 36],
  [20, 71, 48],
].map(([days, total, points], i) => ({
  month: "2025-" + String(i + 1).padStart(2, "0"),
  days,
  total,
  points,
}));

function sample(period: string) {
  const monthly = months.find((row) => row.month === period);
  const sum = (field: "days" | "total" | "points") =>
    months.reduce((n, row) => n + row[field], 0);
  const stats = {
    period,
    days: monthly?.days ?? sum("days"),
    total: monthly?.total ?? sum("total"),
    points: monthly?.points ?? sum("points"),
    months: monthly ? undefined : months,
  };
  const prior = months.reduce(
    (n, row) => (row.month < period ? n + row.points : n),
    0,
  );
  const closing = prior + stats.points;
  const collection = resolveCollection("deer");
  const art = collectionArt(collection, getConstellationStage(closing).stage);
  const hero = {
    id: collection.id,
    label: collection.label,
    before: getConstellationStage(prior).stage,
    art,
    remaining: art.max === null ? 0 : art.max + 1 - closing,
  };
  return { stats, hero };
}

type Props = { period: string } & (
  | { preview: true }
  | { preview?: false; onOpen: (period: string) => void; onPreview: () => void }
);

export function RecapExample(props: Props) {
  const [cache] = useState(() => new RecapCache());
  const { stats, hero } = sample(props.period);
  return (
    <div className="rec-page">
      {props.preview ? (
        <CalendarShare
          key={props.period}
          data={recapCardData(stats, hero)}
          cache={cache}
          previewOnly
        />
      ) : (
        <>
          <RecapHero {...stats} hero={hero} first={false} />
          {stats.months && (
            <YearChart
              months={stats.months}
              onOpen={props.onOpen}
              first={false}
            />
          )}
          <button type="button" className="rec-make" onClick={props.onPreview}>
            <ImageIcon size={18} /> 결산 카드 만들기
          </button>
        </>
      )}
    </div>
  );
}
