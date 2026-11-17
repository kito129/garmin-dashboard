"use client";

import Link from "next/link";
import { useMemo } from "react";
import { BestEffortChart } from "@/components/training/best-effort-chart";
import { RangeSelect } from "@/components/training/range-select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { todayLocal } from "@/lib/dates";
import { EFFORTS, effortSeries, personalBests } from "@/lib/metrics/best-efforts";
import { isRangeKey, type RangeKey, rangeStart } from "@/lib/metrics/range";
import { formatDate, formatDuration, formatPace } from "@/lib/metrics/units";
import type { ActivityListItem } from "@/lib/contract/activities";

const DEFAULT_RANGE: RangeKey = "12";

// Running best efforts over a period of the card's own, independent of the page's date range. The
// record line always counts the whole history, so a short period still shows the real record.
export function BestEffortsCard({ activities }: { activities: ActivityListItem[] }) {
  const [stored, setRange] = useLocalStorage<string>("trends.effortRange", DEFAULT_RANGE);
  const range = isRangeKey(stored) ? stored : DEFAULT_RANGE;
  const today = todayLocal();

  const runs = useMemo(() => activities.filter((a) => a.sport === "running"), [activities]);
  const window = useMemo(() => ({ from: rangeStart(range, runs, today), to: today }), [range, runs, today]);
  const rows = useMemo(
    () =>
      EFFORTS.map((effort) => ({ effort, series: effortSeries(runs, effort.key, window) })).filter(
        ({ series }) => series.dots.length > 0 || series.carryIn !== null,
      ),
    [runs, window],
  );

  // Nothing to show whatever the period: no run has a best effort at all.
  if (!personalBests(runs).some((b) => b.best)) return null;
  const anyInWindow = rows.some(({ series }) => series.dots.length > 0);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-[16rem] flex-1 flex-col gap-1.5">
          <CardTitle>Running best efforts</CardTitle>
          <CardDescription>
            Each dot is a run&apos;s fastest stretch over that distance; the line is the best so far, counting runs
            before the period too.
          </CardDescription>
        </div>
        <RangeSelect value={range} onChange={setRange} label="Best efforts period" />
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-2">
        {!anyInWindow && (
          <p className="text-sm text-muted-foreground lg:col-span-2">
            No best efforts in this period. Try a longer one.
          </p>
        )}
        {rows.map(({ effort, series }) => (
          <div key={effort.key} className="min-w-0">
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <span className="font-medium">{effort.label}</span>
              <span className="text-muted-foreground">
                {series.best ? (
                  <>
                    Best <span className="font-semibold text-foreground">{formatDuration(series.best.seconds)}</span> (
                    {formatPace(effort.meters / series.best.seconds)}) ·{" "}
                    <Link href={`/activities/${series.best.id}`} className="hover:underline">
                      {formatDate(series.best.startLocal)}
                    </Link>
                  </>
                ) : (
                  <>
                    No effort in this period · best before{" "}
                    <span className="font-semibold text-foreground">{formatDuration(series.carryIn)}</span>
                  </>
                )}
              </span>
            </div>
            {series.axis && <BestEffortChart effort={effort} series={series} window={window} />}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
