"use client";

import { useMemo } from "react";
import { MIN_PANEL_HEIGHT } from "@/components/charts/chart-height";
import { EChart, useChartPalette, type EChartsOption } from "@/components/charts/echart";
import { type Panel, stackedOption, tooltipRow, ZOOM_BAND } from "@/components/charts/stream-panels";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatXFor, metricsFor, xAxisFor, type XMode } from "@/lib/metrics/stream-metrics";
import type { Sport } from "@/lib/metrics/sport";
import { formatDate, formatDistance, formatNumber, formatSportSpeed, paceSeconds } from "@/lib/metrics/units";
import type { CompareItem } from "@/lib/contract/activities";

export function Key({ color }: { color: string }) {
  return <span className="inline-block h-0.5 w-4 shrink-0 rounded-full" style={{ background: color }} aria-hidden />;
}

export function OverlayChart({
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
      panelHeight: MIN_PANEL_HEIGHT,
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
  return <EChart option={option} height={panels.length * MIN_PANEL_HEIGHT + ZOOM_BAND} />;
}

export function ZonesCompare({ items, colors }: { items: CompareItem[]; colors: string[] }) {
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

export function SplitsCompare({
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
