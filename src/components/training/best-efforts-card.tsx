"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { BestEffortChart } from "@/components/training/best-effort-chart";
import { RangeSelect } from "@/components/training/range-select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { bestEffortsQuery } from "@/hooks/use-best-efforts";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { errorToast } from "@/lib/api";
import { todayLocal } from "@/lib/dates";
import { isRangeKey, type RangeKey, rangeFrom } from "@/lib/metrics/range";
import { formatDate, formatDuration, formatPace } from "@/lib/metrics/units";

const DEFAULT_RANGE: RangeKey = "12";

// Running best efforts over a period of the card's own, independent of the page's date range. The
// record line always counts the whole history, so a short period still shows the real record.
export function BestEffortsCard() {
  const [stored, setRange] = useLocalStorage<string>("trends.effortRange", DEFAULT_RANGE);
  const range = isRangeKey(stored) ? stored : DEFAULT_RANGE;
  const today = todayLocal();
  const { data, error, isPlaceholderData } = useQuery(bestEffortsQuery({ from: rangeFrom(range, today), to: today }));

  if (error && data === undefined) {
    return (
      <EmptyState icon={SearchX} title="Could not load the best efforts">
        {errorToast(error).message}
      </EmptyState>
    );
  }
  if (!data) return <Skeleton className="h-64 w-full" />;
  // Nothing to show whatever the period: no run has a best effort at all.
  if (!data.bests.some((b) => b.best)) return null;
  const { rows, window } = data;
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
      <CardContent
        className={
          isPlaceholderData
            ? "grid gap-6 opacity-60 transition-opacity lg:grid-cols-2"
            : "grid gap-6 transition-opacity lg:grid-cols-2"
        }
      >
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
