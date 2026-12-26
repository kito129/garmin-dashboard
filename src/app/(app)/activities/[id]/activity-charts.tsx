"use client";

import { useCallback, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Streams } from "@/lib/fit/parse";
import { hasRoute, type Sport } from "@/lib/metrics/sport";
import type { XMode } from "@/lib/metrics/stream-metrics";
import type { Zone } from "@/lib/metrics/zones";
import { RouteCard } from "./route-card";
import { SplitsCard } from "./splits-card";
import { StreamsChart } from "./streams-chart";

export function ActivityCharts({
  streams,
  sport,
  typeKey,
  distanceM,
  hrZones,
  laps,
}: {
  streams: Streams;
  sport: Sport;
  typeKey: string;
  distanceM: number | null;
  // The heart rate zones of the session, to color the heart rate line; null when the activity has no boundaries.
  hrZones?: Zone[] | null;
  // The FIT laps, for the lap selector above the chart.
  laps?: Record<string, unknown>[];
}) {
  // Stream sample under the cursor of either view: the chart moves the dot on the map, the map
  // moves the chart's cursor (`cursor`, which the chart then reports back as `hover`).
  const [hover, setHover] = useState<number | null>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  // Samples inside the chart's zoom window, highlighted on the map and summed up in the stats row; null when not zoomed.
  const [range, setRange] = useState<[number, number] | null>(null);
  const canUseDistance = Boolean(streams.dist) && hasRoute(sport);
  const [mode, setMode] = useState<XMode>(canUseDistance ? "distance" : "time");
  const hasGps = Boolean(streams.lat?.some((v) => v !== null));

  const fromMap = useCallback((index: number | null) => {
    setCursor(index);
    if (index === null) setHover(null);
  }, []);

  return (
    <>
      {hasGps && (
        <RouteCard streams={streams} sport={sport} typeKey={typeKey} hover={hover} range={range} onHover={fromMap} />
      )}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Data</CardTitle>
          {canUseDistance && (
            <ToggleGroup
              type="single"
              size="sm"
              variant="outline"
              value={mode}
              onValueChange={(value) => {
                if (!value) return;
                setMode(value as XMode);
                // The chart remounts on a new axis, unzoomed.
                setRange(null);
              }}
              aria-label="X axis"
            >
              <ToggleGroupItem value="distance">Distance</ToggleGroupItem>
              <ToggleGroupItem value="time">Moving time</ToggleGroupItem>
            </ToggleGroup>
          )}
        </CardHeader>
        <CardContent>
          <StreamsChart
            streams={streams}
            sport={sport}
            mode={mode}
            hrZones={hrZones}
            onHover={hasGps ? setHover : undefined}
            cursor={hasGps ? cursor : undefined}
            onRange={setRange}
            range={range}
            laps={laps}
          />
        </CardContent>
      </Card>
      {hasRoute(sport) && (
        <SplitsCard streams={streams} sport={sport} distanceM={distanceM} linked={mode === "distance"} range={range} />
      )}
    </>
  );
}
