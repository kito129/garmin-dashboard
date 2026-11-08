"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { useChartPalette } from "@/components/charts/echart";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Streams } from "@/lib/fit/parse";
import {
  type ColorBy,
  coordsBetween,
  defaultRouteView,
  gradientExpression,
  gradientStops,
  nearestSample,
  routePoints,
} from "@/lib/metrics/route-gradient";
import type { Sport } from "@/lib/metrics/sport";
import { colorRange, recordedMetrics } from "@/lib/metrics/stream-metrics";

// Nearly square on the activity page, but never taller than most of the screen.
const MAP_SIZE = "aspect-[5/4] max-h-[75vh] min-h-[360px]";

// MapLibre needs the browser.
const RouteMap = dynamic(() => import("./route-map"), {
  ssr: false,
  loading: () => <Skeleton className={`${MAP_SIZE} w-full`} />,
});

// The route of one activity: colored by a metric of the data charts, flat or on 3D terrain, and
// linked to the charts both ways (cursor and zoom window).
export function RouteCard({
  streams,
  sport,
  typeKey,
  hover,
  range,
  onHover,
}: {
  streams: Streams;
  sport: Sport;
  typeKey: string;
  // Stream sample under the chart cursor, and the samples in the charts' zoom window.
  hover: number | null;
  range: [number, number] | null;
  // The sample under the mouse on the route, null when it leaves.
  onHover: (index: number | null) => void;
}) {
  const palette = useChartPalette();
  const lat = streams.lat ?? [];
  const lon = streams.lon ?? [];
  const points = useMemo(() => routePoints(streams.lat ?? [], streams.lon ?? []), [streams]);
  const recorded = useMemo(() => recordedMetrics(streams, sport), [streams, sport]);

  const [view, setView] = useState(() =>
    defaultRouteView(
      sport,
      typeKey,
      recorded.map(({ metric }) => metric.key),
    ),
  );

  // The colored line and its legend, or null for the plain line.
  const heat = useMemo(() => {
    const picked = recorded.find(({ metric }) => metric.key === view.colorBy);
    const domain = picked && colorRange(picked.values);
    if (!picked || !domain) return null;
    const { metric } = picked;
    const gradient = gradientExpression(
      gradientStops(points, picked.values, domain, { inverse: metric.inverse }),
      palette.route.ramp,
      palette.muted,
    );
    if (!gradient) return null;
    return {
      map: { gradient, casing: palette.route.casing },
      label: metric.label,
      // The ramp runs low -> high; for pace that is slow -> fast, so the labels swap ends.
      low: metric.format(metric.inverse ? domain.max : domain.min),
      high: metric.format(metric.inverse ? domain.min : domain.max),
    };
  }, [recorded, view.colorBy, points, palette]);

  // Stable identities: a new track array would make the map re-upload the line on every hover.
  const tracks = useMemo(
    () => [{ color: palette.sport[sport], lat: streams.lat ?? [], lon: streams.lon ?? [] }],
    [palette, sport, streams],
  );
  const highlight = useMemo(
    () => (range ? { coords: coordsBetween(points, range[0], range[1]), color: palette.text } : null),
    [points, range, palette],
  );
  const onTrackHover = useMemo(
    () => (position: { lon: number; lat: number } | null) =>
      onHover(position ? nearestSample(points, position.lon, position.lat) : null),
    [onHover, points],
  );

  const hoverLat = hover === null ? null : lat[hover];
  const hoverLon = hover === null ? null : lon[hover];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>Route</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={view.colorBy} onValueChange={(value) => setView({ ...view, colorBy: value as ColorBy })}>
            <SelectTrigger size="sm" className="w-44" aria-label="Color the route by">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="plain">Plain</SelectItem>
              {recorded.map(({ metric }) => (
                <SelectItem key={metric.key} value={metric.key}>
                  {metric.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <ToggleGroup
            type="single"
            size="sm"
            variant="outline"
            value={view.terrain ? "3d" : "2d"}
            onValueChange={(value) => value && setView({ ...view, terrain: value === "3d" })}
            aria-label="Map view"
          >
            <ToggleGroupItem value="2d">2D</ToggleGroupItem>
            <ToggleGroupItem value="3d">3D</ToggleGroupItem>
          </ToggleGroup>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <RouteMap
          tracks={tracks}
          hover={hoverLat != null && hoverLon != null ? { lat: hoverLat, lon: hoverLon } : null}
          heat={heat?.map}
          terrain={view.terrain}
          highlight={highlight}
          onTrackHover={onTrackHover}
          className={MAP_SIZE}
        />
        {heat && <Legend label={heat.label} ramp={palette.route.ramp} low={heat.low} high={heat.high} />}
      </CardContent>
    </Card>
  );
}

function Legend({ label, ramp, low, high }: { label: string; ramp: readonly string[]; low: string; high: string }) {
  return (
    <div className="text-muted-foreground flex items-center gap-2 text-xs tabular-nums">
      <span className="text-foreground font-medium">{label}</span>
      <span>{low}</span>
      <span
        className="h-2 max-w-64 flex-1 rounded-full"
        style={{ background: `linear-gradient(to right, ${ramp.join(", ")})` }}
        aria-hidden
      />
      <span>{high}</span>
    </div>
  );
}
