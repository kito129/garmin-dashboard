"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { linkZoom } from "@/components/charts/chart-link";
import { ChartFrame, useResponsiveHeight } from "@/components/charts/chart-frame";
import { type EChartsInstance, useChartPalette } from "@/components/charts/echart";
import { splitBarSpec, type SplitBarMetric } from "@/components/charts/splits-bars";
import {
  hasProfile,
  profileLabel,
  profileTitle,
  splitsChartHeight,
  splitsOption,
  type SplitsMetric,
} from "@/components/charts/splits-option";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { useTouch } from "@/hooks/use-touch";
import type { Streams } from "@/lib/fit/parse";
import { lapWindow } from "@/lib/metrics/lap-ranges";
import type { Sport } from "@/lib/metrics/sport";
import { computeSplits, type Split } from "@/lib/metrics/splits";
import { xAxisFor } from "@/lib/metrics/stream-metrics";
import { SplitsTable } from "./sections";
import { SplitsBarChart } from "./splits-bar-chart";

export const SPLIT_OPTIONS = [1000, 2000, 5000, 10_000] as const;
type SplitDistance = (typeof SPLIT_OPTIONS)[number];

// One tab: the profile of a metric along the route (when recorded), then one bar per split.
type SplitsTab = { key: string; label: string; profile: SplitsMetric | null; bars: SplitBarMetric };

function SplitsPanel({
  streams,
  splits,
  sport,
  tab,
  linked,
  range,
}: {
  streams: Streams;
  splits: Split[];
  sport: Sport;
  tab: SplitsTab;
  // The data chart is on the distance axis, so the profile follows its zoom and the other way round.
  linked: boolean;
  // The samples inside the data chart's zoom window, to open the profile at the same window.
  range: [number, number] | null;
}) {
  const palette = useChartPalette();
  const touch = useTouch();
  const { profile, bars } = tab;
  const height = useResponsiveHeight(splitsChartHeight);
  const chart = useRef<EChartsInstance | null>(null);
  // Read once, when the panel mounts: a tab opened while the data chart is zoomed starts at the same window. After
  // that the connected charts keep each other in step.
  const [initialZoom] = useState(() =>
    linked && range ? lapWindow(range, xAxisFor(streams, sport, "distance")) : undefined,
  );
  const profileOption = useMemo(
    () =>
      profile ? splitsOption({ streams, splits, palette, sport, metric: profile, height, touch, zoom: linked }) : null,
    [streams, splits, palette, sport, profile, height, touch, linked],
  );
  useEffect(() => {
    if (chart.current) linkZoom(chart.current, linked);
  }, [linked]);
  const spec = splitBarSpec(bars, sport);
  const withProfile = profile !== null && hasProfile(profile, streams, sport);

  if (!spec) return null;

  return (
    <>
      {withProfile && profileOption && (
        <>
          <p className="mb-1 text-xs font-medium text-muted-foreground">{profileTitle(profile, sport)}</p>
          <ChartFrame
            option={profileOption}
            height={height}
            zoom={linked}
            fullscreen={false}
            preset="compact"
            initialZoom={initialZoom}
            onReady={(instance) => {
              chart.current = instance;
              linkZoom(instance, linked);
            }}
          />
        </>
      )}
      <p className={`mb-1 text-xs font-medium text-muted-foreground ${withProfile ? "mt-3" : ""}`}>{spec.caption}</p>
      {splits.some((s) => spec.value(s) !== null) ? (
        <SplitsBarChart splits={splits} sport={sport} metric={bars} />
      ) : (
        <p className="py-6 text-center text-xs text-muted-foreground">No {spec.name.toLowerCase()} recorded</p>
      )}
    </>
  );
}

// Only lengths shorter than the activity make sense (a 7 km run has no 10 km splits).
const optionsFor = (distanceM: number | null) => SPLIT_OPTIONS.filter((d) => !distanceM || d < distanceM);

function pickSplitLength(distanceM: number | null, stored: SplitDistance, fallback: SplitDistance) {
  const options = optionsFor(distanceM);
  return options.includes(stored) ? stored : options.includes(fallback) ? fallback : options.at(-1);
}

export function SplitsCard({
  streams,
  sport,
  distanceM,
  linked,
  range,
}: {
  streams: Streams;
  sport: Sport;
  distanceM: number | null;
  // The data chart is on the distance axis: the profile chart follows its zoom.
  linked: boolean;
  range: [number, number] | null;
}) {
  const fallback: SplitDistance = sport === "cycling" ? 5000 : 1000;
  const [stored, setStored] = useLocalStorage<SplitDistance>(`splits.${sport}`, fallback);
  const options = optionsFor(distanceM);
  const every = pickSplitLength(distanceM, stored, fallback);
  // The page re-renders on every hover over the route map; keep the splits (and so the chart option) stable.
  const splits = useMemo(() => (every ? computeSplits(streams, every) : []), [streams, every]);

  if (!every || splits.length < 2) return null;
  // Elevation always has its tab (profile plus heart rate bars); power and cadence only when recorded.
  const profiles: SplitsMetric[] = [
    "alt",
    ...(["power", "cadence"] as const).filter((m) => hasProfile(m, streams, sport)),
  ];
  const tabs: SplitsTab[] = [
    { key: "pace", label: splitBarSpec("pace", sport)?.name ?? "Pace", profile: null, bars: "pace" },
    ...profiles.map((profile) => ({
      key: profile,
      label: profileLabel(profile, sport) ?? profile,
      profile,
      bars: profile === "alt" ? ("hr" as const) : profile,
    })),
  ];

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
            {tabs.map((tab) => (
              <TabsTrigger key={tab.key} value={tab.key}>
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {tabs.map((tab) => (
            <TabsContent key={tab.key} value={tab.key}>
              {/* A new axis resets the data chart, so the panel remounts at the full window too. */}
              <SplitsPanel
                key={String(linked)}
                streams={streams}
                splits={splits}
                sport={sport}
                tab={tab}
                linked={linked}
                range={range}
              />
            </TabsContent>
          ))}
        </Tabs>
      </CardContent>
    </Card>
  );
}
