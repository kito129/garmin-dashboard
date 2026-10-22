"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { useChartPalette } from "@/components/charts/echart";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Streams } from "@/lib/fit/parse";
import { hasRoute, type Sport } from "@/lib/metrics/sport";
import { SplitsCard } from "./splits-card";
import { StreamsChart, type XMode } from "./streams-chart";

// MapLibre needs the browser.
const RouteMap = dynamic(() => import("./route-map"), {
  ssr: false,
  loading: () => <Skeleton className="h-[360px] w-full" />,
});

export function ActivityCharts({
  streams,
  sport,
  distanceM,
}: {
  streams: Streams;
  sport: Sport;
  distanceM: number | null;
}) {
  const palette = useChartPalette();
  const [hover, setHover] = useState<number | null>(null);
  const canUseDistance = Boolean(streams.dist) && hasRoute(sport);
  const [mode, setMode] = useState<XMode>(canUseDistance ? "distance" : "time");
  const hasGps = Boolean(streams.lat?.some((v) => v !== null));

  const lat = hover === null ? null : streams.lat?.[hover];
  const lon = hover === null ? null : streams.lon?.[hover];

  return (
    <>
      {hasGps && (
        <Card>
          <CardHeader>
            <CardTitle>Route</CardTitle>
          </CardHeader>
          <CardContent>
            <RouteMap
              tracks={[{ color: palette.sport[sport], lat: streams.lat!, lon: streams.lon! }]}
              hover={lat != null && lon != null ? { lat, lon } : null}
            />
          </CardContent>
        </Card>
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
              onValueChange={(value) => value && setMode(value as XMode)}
              aria-label="X axis"
            >
              <ToggleGroupItem value="distance">Distance</ToggleGroupItem>
              <ToggleGroupItem value="time">Moving time</ToggleGroupItem>
            </ToggleGroup>
          )}
        </CardHeader>
        <CardContent>
          <StreamsChart streams={streams} sport={sport} mode={mode} onHover={hasGps ? setHover : undefined} />
        </CardContent>
      </Card>
      {hasRoute(sport) && <SplitsCard streams={streams} sport={sport} distanceM={distanceM} />}
    </>
  );
}
