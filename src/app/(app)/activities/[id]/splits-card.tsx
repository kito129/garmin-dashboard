"use client";

import { useMemo } from "react";
import { EChart, useChartPalette } from "@/components/charts/echart";
import { hasElevation, splitsChartHeight, splitsOption } from "@/components/charts/splits-option";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { rampGradientCss } from "@/lib/color";
import type { Streams } from "@/lib/fit/parse";
import type { Sport } from "@/lib/metrics/sport";
import { computeSplits, hrDomain, type Split } from "@/lib/metrics/splits";
import { SplitsTable } from "./sections";
import { SplitsBarChart } from "./splits-bar-chart";

export const SPLIT_OPTIONS = [1000, 2000, 5000, 10_000] as const;
type SplitDistance = (typeof SPLIT_OPTIONS)[number];

function SplitsProfileChart({ streams, splits, sport }: { streams: Streams; splits: Split[]; sport: Sport }) {
  const palette = useChartPalette();
  const option = useMemo(() => splitsOption({ streams, splits, palette, sport }), [streams, splits, palette, sport]);
  const domain = hrDomain(splits);
  const missingHr = splits.some((s) => s.avgHr === null);

  return (
    <>
      <p className="text-muted-foreground mb-1 text-xs font-medium">
        {[hasElevation(streams) && "Elevation profile", domain ? "Splits colored by average heart rate" : "Splits"]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <EChart option={option} height={splitsChartHeight(hasElevation(streams))} />
      <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums">
        {domain && (
          <span className="flex items-center gap-2">
            {Math.round(domain.min)} bpm
            <span
              className="h-2 w-24 rounded-sm"
              style={{ background: rampGradientCss(palette.hrRamp) }}
              aria-hidden
            />
            {Math.round(domain.max)} bpm
          </span>
        )}
        {missingHr && (
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-3 rounded-sm" style={{ background: palette.muted }} aria-hidden />
            {domain ? "no heart rate" : "No heart rate recorded"}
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
        <div className="flex min-w-0 flex-col gap-4">
          <div>
            <SplitsProfileChart streams={streams} splits={splits} sport={sport} />
          </div>
          <div>
            <p className="text-muted-foreground mb-1 text-xs font-medium">
              {sport === "cycling" ? "Average speed" : "Average pace"} per split · longer bar is faster
            </p>
            <SplitsBarChart splits={splits} sport={sport} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
