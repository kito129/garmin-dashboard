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
  coordsBetween,
  defaultRouteView,
  gradientExpression,
  gradientStops,
  nearestSample,
  routePoints,
} from "@/lib/metrics/route-gradient";
import type { Sport } from "@/lib/metrics/sport";
import { colorRange, type MetricKey, metricsFor } from "@/lib/metrics/stream-metrics";

// MapLibre needs the browser.
const RouteMap = dynamic(() => import("./route-map"), {
  ssr: false,
  loading: () => <Skeleton className="h-[360px] w-full" />,
});

type ColorBy = MetricKey | "sport";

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
  const points = useMemo(() => routePoints(streams.lat ?? [], streams.lon ?? []), [streams]);

  // The metrics this activity recorded, extracted once.
  const options = useMemo(
    () =>
      metricsFor(sport).flatMap((metric) => {
        const values = metric.extract(streams);
        return values?.some((v) => v !== null) ? [{ metric, values }] : [];
      }),
    [streams, sport],
  );

  const [initial] = useState(() =>
    defaultRouteView(
      sport,
      typeKey,
      options.map((o) => o.metric.key),
    ),
  );
  const [colorBy, setColorBy] = useState<ColorBy>(initial.colorBy);
  const [terrain, setTerrain] = useState(initial.terrain);

  const selected = options.find((o) => o.metric.key === colorBy) ?? null;
  const domain = useMemo(() => (selected ? colorRange(selected.values) : undefined), [selected]);
  const gradient = useMemo(
    () =>
      selected && domain
        ? gradientExpression(
            gradientStops(points, selected.values, domain, { inverse: selected.metric.inverse }),
            palette.route.ramp,
            palette.muted,
          )
        : null,
    [selected, domain, points, palette],
  );

  // Stable identities: a new track array would make the map re-upload the line on every hover.
  const tracks = useMemo(
    () => [{ color: palette.sport[sport], lat: streams.lat ?? [], lon: streams.lon ?? [] }],
    [palette, sport, streams],
  );
  const highlight = useMemo(() => (range ? coordsBetween(points, range[0], range[1]) : null), [points, range]);
  const onTrackHover = useMemo(
    () => (position: { lon: number; lat: number } | null) =>
      onHover(position ? nearestSample(points, position.lon, position.lat) : null),
    [onHover, points],
  );

  const lat = hover === null ? null : streams.lat?.[hover];
  const lon = hover === null ? null : streams.lon?.[hover];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>Route</CardTitle>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={colorBy} onValueChange={(value) => setColorBy(value as ColorBy)}>
            <SelectTrigger size="sm" className="w-44" aria-label="Color the route by">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="sport">Plain</SelectItem>
              {options.map(({ metric }) => (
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
            value={terrain ? "3d" : "2d"}
            onValueChange={(value) => value && setTerrain(value === "3d")}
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
          hover={lat != null && lon != null ? { lat, lon } : null}
          gradient={gradient}
          casing={palette.route.casing}
          terrain={terrain}
          highlight={highlight}
          highlightColor={palette.text}
          onTrackHover={onTrackHover}
        />
        {selected && domain && gradient && (
          <Legend
            label={selected.metric.label}
            ramp={palette.route.ramp}
            // The ramp runs low -> high; for pace that is slow -> fast, so the labels swap ends.
            low={selected.metric.format(selected.metric.inverse ? domain.max : domain.min)}
            high={selected.metric.format(selected.metric.inverse ? domain.min : domain.max)}
          />
        )}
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
