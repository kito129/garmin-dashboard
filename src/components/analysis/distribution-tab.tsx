"use client";

import { useMemo } from "react";
import { BarsLineChart } from "@/components/charts/bars-line-chart";
import { useChartPalette } from "@/components/charts/echart";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  DISTANCE_BINS_KM,
  REST_BANDS,
  restBand,
  type DistanceBinKm,
  type RunAnalysis,
  type RunDistribution,
} from "@/lib/contract/analysis";
import { formatDay } from "@/lib/dates";
import { formatDuration, formatNumber } from "@/lib/metrics/units";

type Percentiles = RunDistribution["pacePercentiles"];

const ordinal = (p: number) => {
  const n = Math.round(p * 100);
  const last = n % 10;
  const suffix =
    n % 100 >= 11 && n % 100 <= 13 ? "th" : last === 1 ? "st" : last === 2 ? "nd" : last === 3 ? "rd" : "th";
  return `${n}${suffix}`;
};

// One bar per percentile, as tall as the value at that percentile (no bar when there is none); the label is
// the percentile.
function percentileInput(
  list: Percentiles,
  name: string,
  color: string,
  scale: (v: number) => number,
  axis: (v: number) => string,
  title: (v: number) => string,
) {
  return {
    labels: list.map((q) => `${Math.round(q.p * 100)}%`),
    titles: list.map((q) => `${ordinal(q.p)} percentile: ${q.value === null ? "–" : title(q.value)}`),
    bars: { name, values: list.map((q) => (q.value === null ? null : scale(q.value))), color },
    format: axis,
  };
}

function NoRuns({ message = "No runs in this range" }: { message?: string }) {
  return <CardContent className="py-12 text-center text-sm text-muted-foreground">{message}</CardContent>;
}

export function DistributionTab({
  data,
  binKm,
  onBinKm,
}: {
  data: RunAnalysis;
  binKm: DistanceBinKm;
  onBinKm: (value: DistanceBinKm) => void;
}) {
  const palette = useChartPalette();
  const { distribution } = data;
  const { rest } = distribution;

  const histogram = useMemo(
    () => ({
      labels: distribution.distanceKm.map((b) => `${b.from}–${b.to}`),
      titles: distribution.distanceKm.map((b) => `${b.from}–${b.to} km`),
      bars: { name: "Runs", values: distribution.distanceKm.map((b) => b.count), color: palette.sport.running },
      format: (v: number) => formatNumber(v, 0),
    }),
    [distribution.distanceKm, palette],
  );

  const pace = useMemo(
    () =>
      percentileInput(
        distribution.pacePercentiles,
        "Pace",
        palette.sport.running,
        (v) => v,
        formatDuration,
        (v) => `${formatDuration(v)} /km`,
      ),
    [distribution.pacePercentiles, palette],
  );
  const distance = useMemo(
    () =>
      percentileInput(
        distribution.distancePercentiles,
        "Distance",
        palette.sport.running,
        (v) => v / 1000,
        (v) => formatNumber(v, 1, " km"),
        (v) => formatNumber(v / 1000, 1, " km"),
      ),
    [distribution.distancePercentiles, palette],
  );

  const restInput = useMemo(
    () => ({
      labels: rest.dates.map((d) => formatDay(d, "d MMM yy")),
      titles: rest.dates.map((d) => formatDay(d, "EEE d MMMM yyyy")),
      bars: {
        name: "Days since previous run",
        values: rest.days,
        color: palette.sport.running,
        colors: rest.days.map((d) => palette.restBand[restBand(d)]),
      },
      lines: [
        { name: "Mean so far", values: rest.mean, color: palette.training.fitness },
        ...(rest.fit
          ? [
              {
                name: "Trend",
                values: rest.days.map((_, i) => rest.fit!.slope * i + rest.fit!.intercept),
                color: palette.textSecondary,
                dashed: true,
              },
            ]
          : []),
      ],
      format: (v: number) => formatNumber(v, 1),
    }),
    [rest, palette],
  );

  const empty = data.count === 0;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Distance</CardTitle>
          <CardDescription>Runs by distance, in bins of {binKm} km.</CardDescription>
          <CardAction>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={String(binKm)}
              onValueChange={(v) => {
                const next = DISTANCE_BINS_KM.find((b) => String(b) === v);
                if (next) onBinKm(next);
              }}
              aria-label="Bin width"
            >
              {DISTANCE_BINS_KM.map((b) => (
                <ToggleGroupItem key={b} value={String(b)}>
                  {b} km
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </CardAction>
        </CardHeader>
        {empty ? (
          <NoRuns />
        ) : distribution.distanceKm.length === 0 ? (
          <NoRuns message="No runs with a distance in this range" />
        ) : (
          <CardContent>
            <BarsLineChart input={histogram} />
          </CardContent>
        )}
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Pace percentiles</CardTitle>
            <CardDescription>Each bar is the pace (min/km) at that percentile.</CardDescription>
          </CardHeader>
          {empty ? (
            <NoRuns />
          ) : (
            <CardContent>
              <BarsLineChart input={pace} />
            </CardContent>
          )}
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Distance percentiles</CardTitle>
            <CardDescription>Each bar is the distance (km) at that percentile.</CardDescription>
          </CardHeader>
          {empty ? (
            <NoRuns />
          ) : (
            <CardContent>
              <BarsLineChart input={distance} />
            </CardContent>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Days between runs</CardTitle>
          <CardDescription>With the mean so far and a straight-line fit.</CardDescription>
        </CardHeader>
        {empty ? (
          <NoRuns />
        ) : rest.days.length === 0 ? (
          <CardContent className="py-12 text-center text-sm text-muted-foreground">Needs two runs or more</CardContent>
        ) : (
          <CardContent>
            <BarsLineChart input={restInput} height={260} />
            <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {REST_BANDS.map((band, i) => (
                <li key={band.label} className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-sm" style={{ backgroundColor: palette.restBand[i] }} />
                  {band.label}
                </li>
              ))}
            </ul>
          </CardContent>
        )}
      </Card>
    </div>
  );
}
