"use client";

import { useMemo } from "react";
import { EChart, useChartPalette } from "@/components/charts/echart";
import {
  hasProfile,
  profileLabel,
  profileTitle,
  splitPaint,
  splitsChartHeight,
  splitsOption,
  type SplitsMetric,
} from "@/components/charts/splits-option";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { rampGradientCss } from "@/lib/color";
import type { Streams } from "@/lib/fit/parse";
import type { Sport } from "@/lib/metrics/sport";
import { computeSplits, type Split } from "@/lib/metrics/splits";
import { SplitsTable } from "./sections";
import { SplitsBarChart } from "./splits-bar-chart";

export const SPLIT_OPTIONS = [1000, 2000, 5000, 10_000] as const;
type SplitDistance = (typeof SPLIT_OPTIONS)[number];

function SplitsProfileChart({
  streams,
  splits,
  sport,
  metric,
}: {
  streams: Streams;
  splits: Split[];
  sport: Sport;
  metric: SplitsMetric;
}) {
  const palette = useChartPalette();
  const option = useMemo(
    () => splitsOption({ streams, splits, palette, sport, metric }),
    [streams, splits, palette, sport, metric],
  );
  const paint = splitPaint(metric, sport);
  const domain = paint.domain(splits);
  const missing = splits.some((s) => paint.value(s) === null);
  const withProfile = hasProfile(metric, streams, sport);

  return (
    <>
      <p className="text-muted-foreground mb-1 text-xs font-medium">
        {[withProfile && profileTitle(metric, sport), domain ? `Splits colored by average ${paint.name}` : "Splits"]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <EChart option={option} height={splitsChartHeight(withProfile)} />
      <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
        {domain && (
          <span className="flex items-center gap-2">
            {paint.format(domain.min)}
            <span
              className="h-2 w-24 rounded-sm"
              style={{ background: rampGradientCss(paint.ramp(palette)) }}
              aria-hidden
            />
            {paint.format(domain.max)}
          </span>
        )}
        {missing && (
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-3 rounded-sm" style={{ background: palette.muted }} aria-hidden />
            {domain ? `no ${paint.name}` : `No ${paint.name} recorded`}
          </span>
        )}
      </div>
    </>
  );
}

// Only lengths shorter than the activity make sense (a 7 km run has no 10 km splits).
const optionsFor = (distanceM: number | null) => SPLIT_OPTIONS.filter((d) => !distanceM || d < distanceM);

function pickSplitLength(distanceM: number | null, stored: SplitDistance, fallback: SplitDistance) {
  const options = optionsFor(distanceM);
  return options.includes(stored) ? stored : options.includes(fallback) ? fallback : options.at(-1);
}

export function SplitsCard({ streams, sport, distanceM }: { streams: Streams; sport: Sport; distanceM: number | null }) {
  const fallback: SplitDistance = sport === "cycling" ? 5000 : 1000;
  const [stored, setStored] = useLocalStorage<SplitDistance>(`splits.${sport}`, fallback);
  const options = optionsFor(distanceM);
  const every = pickSplitLength(distanceM, stored, fallback);
  // The page re-renders on every hover over the route map; keep the splits (and so the chart option) stable.
  const splits = useMemo(() => (every ? computeSplits(streams, every) : []), [streams, every]);

  if (!every || splits.length < 2) return null;
  // Elevation always has its chart (the splits colored by heart rate); power and cadence only when recorded.
  const metrics: SplitsMetric[] = ["alt", ...(["power", "cadence"] as const).filter((m) => hasProfile(m, streams, sport))];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>Splits</CardTitle>
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={String(every)}
          onValueChange={(value) => value && setStored(Number(value) as SplitDistance)}
          aria-label="Split length"
        >
          {options.map((d) => (
            <ToggleGroupItem key={d} value={String(d)}>
              {d / 1000} km
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </CardHeader>
      <CardContent className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,45%)]">
        <SplitsTable splits={splits} sport={sport} every={every} bare />
        <Tabs defaultValue="pace" className="min-w-0">
          <TabsList>
            <TabsTrigger value="pace">{sport === "cycling" ? "Speed" : "Pace"}</TabsTrigger>
            {metrics.map((metric) => (
              <TabsTrigger key={metric} value={metric}>
                {profileLabel(metric, sport)}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="pace">
            <p className="text-muted-foreground mb-1 text-xs font-medium">
              {sport === "cycling" ? "Average speed" : "Average pace"} per split · longer bar is faster
            </p>
            <SplitsBarChart splits={splits} sport={sport} />
          </TabsContent>
          {metrics.map((metric) => (
            <TabsContent key={metric} value={metric}>
              <SplitsProfileChart streams={streams} splits={splits} sport={sport} metric={metric} />
            </TabsContent>
          ))}
        </Tabs>
      </CardContent>
    </Card>
  );
}
