"use client";

import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { EChart, useChartPalette, type EChartsOption } from "@/components/charts/echart";
import { PANEL_HEIGHT, type Panel, stackedOption, tooltipRow, ZOOM_BAND } from "@/components/charts/stream-panels";
import { PageHeader } from "@/components/page-header";
import { SportIcon } from "@/components/sport";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { fetchJson } from "@/lib/api";
import type { Streams } from "@/lib/fit/parse";
import { formatXFor, metricsFor, xAxisFor, type XMode } from "@/lib/metrics/stream-metrics";
import { deltaPercent, findSimilar, MAX_COMPARE } from "@/lib/metrics/compare";
import { hasRoute, type Sport } from "@/lib/metrics/sport";
import type { Split } from "@/lib/metrics/splits";
import {
  formatDate,
  formatDistance,
  formatDuration,
  formatNumber,
  formatPace,
  formatSportSpeed,
  paceSeconds,
} from "@/lib/metrics/units";
import type { Zone } from "@/lib/metrics/zones";
import type { ActivityListItem } from "@/lib/queries/activities";

const RouteMap = dynamic(() => import("../activities/[id]/route-map"), {
  ssr: false,
  loading: () => <Skeleton className="h-[360px] w-full" />,
});

export type CompareItem = {
  id: number;
  name: string;
  sport: Sport;
  typeKey: string;
  startLocal: string;
  stats: {
    distanceM: number | null;
    movingS: number | null;
    avgSpeedMps: number | null;
    gapMps: number | null;
    elevGainM: number | null;
    avgHr: number | null;
    maxHr: number | null;
    avgPowerW: number | null;
    avgCadence: number | null;
    trainingLoad: number | null;
    aerobicTe: number | null;
    calories: number | null;
  };
  streams: Streams | null;
  splits: Split[];
  hrZones: Zone[] | null;
};

type Stats = CompareItem["stats"];
type Row = {
  label: string;
  value: (s: Stats) => number | null;
  format: (v: number | null) => string;
  show?: boolean;
  // Pace rows compare seconds per km; percent of a speed reads backwards for a pace.
  paceDelta?: boolean;
};

function Key({ color }: { color: string }) {
  return <span className="inline-block h-0.5 w-4 shrink-0 rounded-full" style={{ background: color }} aria-hidden />;
}

function Delta({ value, reference }: { value: number | null; reference: number | null }) {
  const pct = deltaPercent(value, reference);
  if (pct === null || Math.abs(pct) < 0.05) return null;
  return (
    <span className="ml-1.5 text-xs text-muted-foreground">
      {pct > 0 ? "+" : "−"}
      {Math.abs(pct).toFixed(1)}%
    </span>
  );
}

// Seconds per km slower (+) or faster (−) than the reference.
function PaceDelta({ value, reference }: { value: number | null; reference: number | null }) {
  const a = paceSeconds(value);
  const b = paceSeconds(reference);
  if (a === null || b === null || Math.abs(a - b) < 1) return null;
  return (
    <span className="ml-1.5 text-xs text-muted-foreground">
      {a > b ? "+" : "−"}
      {Math.round(Math.abs(a - b))}s
    </span>
  );
}

function AddActivity({ items, onAdd }: { items: CompareItem[]; onAdd: (id: number) => void }) {
  const [open, setOpen] = useState(false);
  const { data = [] } = useQuery({
    queryKey: ["activities"],
    queryFn: () => fetchJson<ActivityListItem[]>("/api/activities"),
    enabled: open,
  });
  const reference = data.find((a) => a.id === items[0]?.id);
  const taken = new Set(items.map((i) => i.id));
  const similar = reference ? findSimilar(reference, data).filter((a) => !taken.has(a.id)) : [];
  const similarIds = new Set(similar.map((a) => a.id));
  const rest = data.filter((a) => !taken.has(a.id) && !similarIds.has(a.id));

  const item = (a: ActivityListItem) => (
    <CommandItem
      key={a.id}
      value={`${a.name} ${a.locationName ?? ""} ${a.startLocal} ${a.id}`}
      onSelect={() => {
        setOpen(false);
        onAdd(a.id);
      }}
    >
      <SportIcon sport={a.sport} />
      <span className="truncate">{a.name || "Untitled"}</span>
      <span className="ml-auto shrink-0 text-xs text-muted-foreground">
        {formatDate(a.startLocal)} · {formatDistance(a.distanceM)}
      </span>
    </CommandItem>
  );

  return (
    <>
      <Button size="sm" variant="outline" disabled={items.length >= MAX_COMPARE} onClick={() => setOpen(true)}>
        <Plus />
        Add activity
      </Button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Add an activity to the comparison">
        <CommandInput placeholder="Search by name, place or date" />
        <CommandList>
          <CommandEmpty>No activities found.</CommandEmpty>
          {similar.length > 0 && <CommandGroup heading="Same route">{similar.map(item)}</CommandGroup>}
          <CommandGroup heading="All activities">{rest.map(item)}</CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}

function OverlayChart({
  items,
  colors,
  sport,
  mode,
}: {
  items: CompareItem[];
  colors: string[];
  sport: Sport;
  mode: XMode;
}) {
  const palette = useChartPalette();
  const formatX = formatXFor(mode);

  const panels = useMemo<Panel[]>(() => {
    const withStreams = items.map((item, i) => ({ item, color: colors[i] })).filter((x) => x.item.streams);
    return metricsFor(sport).flatMap((metric) => {
      const series = withStreams.flatMap(({ item, color }) => {
        const values = metric.extract(item.streams!);
        return values?.some((v) => v !== null)
          ? [{ name: item.name, color, xs: xAxisFor(item.streams!, sport, mode), values }]
          : [];
      });
      return series.length ? [{ metric, series }] : [];
    });
  }, [items, colors, sport, mode]);

  const option = useMemo<EChartsOption>(() => {
    // seriesIndex -> panel, so the tooltip formats each value with its metric.
    const panelOf = panels.flatMap((panel) => panel.series.map(() => panel));
    return stackedOption({
      panels,
      palette,
      formatX,
      tooltip: (params) => {
        const list = params as {
          seriesIndex: number;
          seriesName: string;
          color: string;
          value: [number, number | null];
        }[];
        if (!list.length) return "";
        const metric = panelOf[list[0].seriesIndex]?.metric;
        const rows = list
          .map((p) =>
            p.value[1] === null ? "" : tooltipRow(p.color, p.seriesName, metric.format(p.value[1]), palette),
          )
          .join("");
        return `<div style="min-width:200px"><div style="color:${palette.muted};margin-bottom:4px">${metric.label} at ${formatX(list[0].value[0])}</div>${rows}</div>`;
      },
    });
  }, [panels, palette, formatX]);

  if (!panels.length) return <p className="text-sm text-muted-foreground">No time series to compare.</p>;
  return <EChart option={option} height={panels.length * PANEL_HEIGHT + ZOOM_BAND} />;
}

function ZonesCompare({ items, colors }: { items: CompareItem[]; colors: string[] }) {
  const zones = [5, 4, 3, 2, 1];
  const share = (item: CompareItem, zone: number) => {
    const total = item.hrZones?.reduce((sum, z) => sum + z.seconds, 0) ?? 0;
    const seconds = item.hrZones?.find((z) => z.zone === zone)?.seconds ?? 0;
    return total ? seconds / total : 0;
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Heart rate zones (share of time)</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {zones.map((zone) => (
          <div key={zone} className="grid grid-cols-[4rem_1fr] items-center gap-3 text-sm">
            <span className="font-medium">Zone {zone}</span>
            <div className="flex flex-col gap-1">
              {items.map((item, i) => {
                const value = share(item, zone);
                return (
                  <div key={item.id} className="grid grid-cols-[1fr_3rem] items-center gap-2">
                    <div className="h-2 rounded-sm bg-muted">
                      <div
                        className="h-2 rounded-r-sm"
                        style={{ width: `${value * 100}%`, background: colors[i], minWidth: value > 0 ? 2 : 0 }}
                      />
                    </div>
                    <span className="text-right text-xs tabular-nums">{Math.round(value * 100)}%</span>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function SplitsCompare({
  items,
  colors,
  sport,
  every,
}: {
  items: CompareItem[];
  colors: string[];
  sport: Sport;
  every: number;
}) {
  const count = Math.max(...items.map((i) => i.splits.length));
  if (count < 2) return null;
  const reference = items[0].splits;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Splits ({formatDistance(every)})</CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>#</TableHead>
              {items.map((item, i) => (
                <TableHead key={item.id} className="text-right">
                  <span className="inline-flex items-center gap-1.5">
                    <Key color={colors[i]} />
                    {formatDate(item.startLocal)}
                  </span>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody className="tabular-nums">
            {Array.from({ length: count }, (_, k) => (
              <TableRow key={k}>
                <TableCell>{k + 1}</TableCell>
                {items.map((item, i) => {
                  const split = item.splits[k];
                  if (!split)
                    return (
                      <TableCell key={item.id} className="text-right">
                        –
                      </TableCell>
                    );
                  const ref = reference[k];
                  // Seconds per km (or per split) faster/slower than the reference, for foot sports.
                  const diff =
                    i > 0 && ref && sport !== "cycling"
                      ? (paceSeconds(split.avgSpeedMps) ?? 0) - (paceSeconds(ref.avgSpeedMps) ?? 0)
                      : null;
                  return (
                    <TableCell key={item.id} className="text-right">
                      {formatSportSpeed(sport, split.avgSpeedMps)}
                      {diff !== null && Math.abs(diff) >= 1 && (
                        <span className="ml-1.5 text-xs text-muted-foreground">
                          {diff > 0 ? "+" : "−"}
                          {Math.round(Math.abs(diff))}s
                        </span>
                      )}
                      <div className="text-xs text-muted-foreground">{formatNumber(split.avgHr, 0, " bpm")}</div>
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

// HTML marks use CSS tokens so server and client render the same markup in either theme;
// the canvas chart and the map take the hex values from the chart palette.
const cssColors = ["var(--series-1)", "var(--series-2)", "var(--series-3)"];

export function CompareView({ items, sport, splitEvery }: { items: CompareItem[]; sport: Sport; splitEvery: number }) {
  const router = useRouter();
  const palette = useChartPalette();
  const colors = cssColors;
  const route = hasRoute(sport);
  const [mode, setMode] = useState<XMode>(route ? "distance" : "time");

  const setIds = (ids: number[]) => router.push(`/compare?ids=${ids.join(",")}`);
  const ref = items[0].stats;
  const onFoot = sport === "running" || sport === "hiking";

  const allRows: Row[] = [
    { label: "Distance", value: (s) => s.distanceM, format: (v) => formatDistance(v) },
    { label: "Moving time", value: (s) => s.movingS, format: (v) => formatDuration(v) },
    {
      label: onFoot ? "Avg pace" : "Avg speed",
      value: (s) => s.avgSpeedMps,
      format: (v) => formatSportSpeed(sport, v),
      paceDelta: onFoot,
    },
    {
      label: "Grade adjusted pace",
      value: (s) => s.gapMps,
      format: (v) => formatPace(v),
      show: sport === "running",
      paceDelta: true,
    },
    { label: "Elevation gain", value: (s) => s.elevGainM, format: (v) => formatNumber(v, 0, " m"), show: route },
    { label: "Avg heart rate", value: (s) => s.avgHr, format: (v) => formatNumber(v, 0, " bpm") },
    { label: "Max heart rate", value: (s) => s.maxHr, format: (v) => formatNumber(v, 0, " bpm") },
    { label: "Avg power", value: (s) => s.avgPowerW, format: (v) => formatNumber(v, 0, " W") },
    { label: "Cadence", value: (s) => s.avgCadence, format: (v) => formatNumber(v, 0) },
    { label: "Training load", value: (s) => s.trainingLoad, format: (v) => formatNumber(v, 0) },
    { label: "Aerobic TE", value: (s) => s.aerobicTe, format: (v) => formatNumber(v, 1) },
    { label: "Calories", value: (s) => s.calories, format: (v) => formatNumber(v, 0, " kcal") },
  ];
  const rows = allRows.filter((row) => row.show !== false && items.some((item) => row.value(item.stats) !== null));

  const tracks = items
    .map((item, i) => ({ item, color: palette.series[i] }))
    .filter(({ item }) => item.streams?.lat?.some((v) => v !== null))
    .map(({ item, color }) => ({ color, lat: item.streams!.lat!, lon: item.streams!.lon! }));

  return (
    <>
      <PageHeader title="Compare" description="The first activity is the reference for the deltas">
        <AddActivity items={items} onAdd={(id) => setIds([...items.map((i) => i.id), id])} />
      </PageHeader>

      <div className="flex flex-col gap-4 p-4">
        <ul className="flex flex-wrap gap-2" aria-label="Activities in this comparison">
          {items.map((item, i) => (
            <li key={item.id} className="flex items-center gap-2 rounded-lg border bg-card py-1.5 pr-1 pl-3 text-sm">
              <Key color={colors[i]} />
              <SportIcon sport={item.sport} />
              <Link href={`/activities/${item.id}`} className="font-medium hover:underline">
                {item.name}
              </Link>
              <span className="text-muted-foreground">{formatDate(item.startLocal)}</span>
              {i === 0 && <span className="text-xs text-muted-foreground">(reference)</span>}
              <Button
                size="icon"
                variant="ghost"
                className="size-7"
                aria-label={`Remove ${item.name}`}
                onClick={() => setIds(items.filter((x) => x.id !== item.id).map((x) => x.id))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>

        {items.length < 2 ? (
          <p className="text-sm text-muted-foreground">Add at least one more activity to compare.</p>
        ) : (
          <>
            <Card>
              <CardContent className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead />
                      {items.map((item, i) => (
                        <TableHead key={item.id} className="text-right">
                          <span className="inline-flex items-center gap-1.5">
                            <Key color={colors[i]} />
                            {formatDate(item.startLocal)}
                          </span>
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody className="tabular-nums">
                    {rows.map((row) => (
                      <TableRow key={row.label}>
                        <TableCell className="text-muted-foreground">{row.label}</TableCell>
                        {items.map((item, i) => (
                          <TableCell key={item.id} className="text-right whitespace-nowrap">
                            {row.format(row.value(item.stats))}
                            {i > 0 &&
                              (row.paceDelta ? (
                                <PaceDelta value={row.value(item.stats)} reference={row.value(ref)} />
                              ) : (
                                <Delta value={row.value(item.stats)} reference={row.value(ref)} />
                              ))}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <CardTitle>Data</CardTitle>
                {route && (
                  <ToggleGroup
                    type="single"
                    size="sm"
                    variant="outline"
                    value={mode}
                    onValueChange={(value) => value && setMode(value as XMode)}
                    aria-label="Align by"
                  >
                    <ToggleGroupItem value="distance">By distance</ToggleGroupItem>
                    <ToggleGroupItem value="time">By moving time</ToggleGroupItem>
                  </ToggleGroup>
                )}
              </CardHeader>
              <CardContent>
                <OverlayChart items={items} colors={palette.series} sport={sport} mode={mode} />
              </CardContent>
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
              {tracks.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Routes</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <RouteMap tracks={tracks} />
                  </CardContent>
                </Card>
              )}
              {items.some((item) => item.hrZones) && <ZonesCompare items={items} colors={colors} />}
            </div>

            <SplitsCompare items={items} colors={colors} sport={sport} every={splitEvery} />
          </>
        )}
      </div>
    </>
  );
}
