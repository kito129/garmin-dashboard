"use client";

import { useMemo, useState } from "react";
import { EChart, useChartPalette, type EChartsOption } from "@/components/charts/echart";
import { PANEL_HEIGHT, type Panel, stackedOption, ZOOM_BAND } from "@/components/charts/stream-panels";
import type { Streams } from "@/lib/fit/parse";
import { formatXFor, metricsFor, xAxisFor, type XMode } from "@/lib/metrics/stream-metrics";
import { nearestIndex } from "@/lib/metrics/series";
import type { Sport } from "@/lib/metrics/sport";
import { readoutAt } from "@/lib/metrics/stream-readout";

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
  // Sample under the cursor, kept here (not only forwarded to the map) so the readout works
  // for activities without GPS too.
  const [hover, setHover] = useState<{ xs: number[]; index: number } | null>(null);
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
        // The values sit in the readout under the chart; the tooltip only says where the cursor is.
        tooltip: (params) => {
          const index = (params as { dataIndex: number }[])[0]?.dataIndex;
          return index === undefined ? "" : `<span style="color:${palette.muted}">${formatX(xs[index])}</span>`;
        },
      }),
    [panels, palette, formatX, xs],
  );

  const onEvents = useMemo(
    () => {
      const report = (index: number | null) => {
        setHover(index === null ? null : { xs, index });
        onHover?.(index);
      };
      return {
        updateAxisPointer: (event: unknown) => {
          const value = (event as { axesInfo?: { axisDim: string; value: number }[] }).axesInfo?.find(
            (a) => a.axisDim === "x",
          )?.value;
          report(value === undefined ? null : nearestIndex(xs, value));
        },
        globalout: () => report(null),
      };
    },
    [onHover, xs],
  );

  const cells = readoutAt(
    panels.map(({ metric, series: [s] }) => ({
      key: metric.key,
      label: metric.label,
      color: s.color,
      format: metric.format,
      values: s.values,
    })),
    // A switch of x axis remounts the chart without a mouse-out; its old index no longer applies.
    hover?.xs === xs ? hover.index : null,
  );

  if (!panels.length) return <p className="text-muted-foreground text-sm">No time series recorded for this activity.</p>;

  return (
    <>
      <dl className="mb-2 grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-x-4 gap-y-2 border-b pb-3">
        {cells.map((cell) => (
          <div key={cell.key}>
            <dt className="text-muted-foreground flex items-center gap-1.5 text-xs">
              <span className="inline-block h-0.5 w-3" style={{ background: cell.color }} aria-hidden />
              {cell.label}
            </dt>
            <dd className="text-sm font-semibold tabular-nums">{cell.value ?? "–"}</dd>
          </div>
        ))}
      </dl>
      <EChart option={option} height={panels.length * PANEL_HEIGHT + ZOOM_BAND} onEvents={onEvents} />
    </>
  );
}
