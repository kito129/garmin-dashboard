"use client";

import { useMemo } from "react";
import { EChart, useChartPalette, type EChartsOption } from "@/components/charts/echart";
import {
  formatXFor,
  metricsFor,
  PANEL_HEIGHT,
  type Panel,
  stackedOption,
  tooltipRow,
  xAxisFor,
  type XMode,
  ZOOM_BAND,
} from "@/components/charts/stream-panels";
import type { Streams } from "@/lib/fit/parse";
import { nearestIndex } from "@/lib/metrics/series";
import type { Sport } from "@/lib/metrics/sport";

export type { XMode };

export function StreamsChart({
  streams,
  sport,
  mode,
  onHover,
}: {
  streams: Streams;
  sport: Sport;
  mode: XMode;
  onHover?: (index: number | null) => void;
}) {
  const palette = useChartPalette();
  const xs = useMemo(() => xAxisFor(streams, sport, mode), [streams, sport, mode]);
  const formatX = formatXFor(mode);

  const panels = useMemo<Panel[]>(
    () =>
      metricsFor(sport).flatMap((metric) => {
        const values = metric.extract(streams);
        return values?.some((v) => v !== null)
          ? [{ metric, series: [{ name: metric.label, color: metric.color(palette), xs, values }] }]
          : [];
      }),
    [streams, sport, palette, xs],
  );

  const option = useMemo<EChartsOption>(
    () =>
      stackedOption({
        panels,
        palette,
        formatX,
        // One tooltip for every panel: all metrics at the hovered sample.
        tooltip: (params) => {
          const index = (params as { dataIndex: number }[])[0]?.dataIndex;
          if (index === undefined) return "";
          const rows = panels
            .map(({ metric, series: [s] }) => {
              const value = s.values[index];
              return value === null || value === undefined ? "" : tooltipRow(s.color, metric.label, metric.format(value), palette);
            })
            .join("");
          return `<div style="min-width:160px"><div style="color:${palette.muted};margin-bottom:4px">${formatX(xs[index])}</div>${rows}</div>`;
        },
      }),
    [panels, palette, formatX, xs],
  );

  const onEvents = useMemo(
    () => ({
      updateAxisPointer: (event: unknown) => {
        const value = (event as { axesInfo?: { axisDim: string; value: number }[] }).axesInfo?.find(
          (a) => a.axisDim === "x",
        )?.value;
        onHover?.(value === undefined ? null : nearestIndex(xs, value));
      },
      globalout: () => onHover?.(null),
    }),
    [onHover, xs],
  );

  if (!panels.length) return <p className="text-muted-foreground text-sm">No time series recorded for this activity.</p>;

  return <EChart option={option} height={panels.length * PANEL_HEIGHT + ZOOM_BAND} onEvents={onEvents} />;
}
