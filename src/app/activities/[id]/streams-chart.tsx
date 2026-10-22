"use client";

import { useMemo } from "react";
import { EChart, axisStyle, baseOption, useChartPalette, type EChartsOption } from "@/components/charts/echart";
import type { ChartPalette } from "@/lib/chart-theme";
import type { Streams } from "@/lib/fit/parse";
import { nearestIndex, rollingMean } from "@/lib/metrics/series";
import { hasRoute, type Sport } from "@/lib/metrics/sport";
import { movingTime } from "@/lib/metrics/splits";
import { formatDuration } from "@/lib/metrics/units";

type Series = (number | null)[];
type Panel = {
  key: string;
  label: string;
  color: string;
  values: Series;
  format: (v: number) => string;
  axisFormat?: (v: number) => string;
  inverse?: boolean;
  area?: boolean;
};

export type XMode = "distance" | "time";

const PANEL_HEIGHT = 112;
const ZOOM_BAND = 56;

const paceLabel = (secondsPerKm: number) => formatDuration(secondsPerKm);

const NICE = [1, 2, 2.5, 5];
const PACE_STEPS = [5, 10, 15, 20, 30, 60, 120, 300];

function niceStep(span: number, ticks: number, pace: boolean): number {
  const raw = span / ticks;
  if (pace) return PACE_STEPS.find((s) => s >= raw) ?? 600;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  return (NICE.find((m) => m * magnitude >= raw) ?? 10) * magnitude;
}

// Axis range from the 2nd-98th percentile so a slow first step or a GPS spike doesn't flatten
// the whole panel (outliers are clipped at the edge, the tooltip still shows them), rounded to a
// clean step so tick labels are round numbers.
function robustRange(values: Series, pace = false): { min: number; max: number; interval: number } | undefined {
  const sorted = values.filter((v): v is number => v !== null).sort((a, b) => a - b);
  if (sorted.length < 10) return undefined;
  const lo = sorted[Math.floor(sorted.length * 0.02)];
  const hi = sorted[Math.ceil(sorted.length * 0.98) - 1];
  const interval = niceStep(Math.max(hi - lo, 1), 3, pace);
  return { min: Math.floor(lo / interval) * interval, max: Math.ceil(hi / interval) * interval, interval };
}

function buildPanels(streams: Streams, sport: Sport, p: ChartPalette): Panel[] {
  const panels: Panel[] = [];
  const onFoot = sport === "running" || sport === "hiking";

  if (streams.speed && sport !== "swimming") {
    const speed = rollingMean(streams.speed, 9);
    if (onFoot) {
      // Pace explodes while standing still; hide anything slower than 30 min/km.
      const pace = speed.map((v) => (v === null || v < 1000 / 1800 ? null : 1000 / v));
      panels.push({
        key: "pace",
        label: "Pace",
        color: p.metric.speed,
        values: pace,
        format: (v) => `${paceLabel(v)} /km`,
        axisFormat: paceLabel,
        inverse: true,
      });
    } else {
      panels.push({
        key: "speed",
        label: "Speed",
        color: p.metric.speed,
        values: speed.map((v) => (v === null ? null : v * 3.6)),
        format: (v) => `${v.toFixed(1)} km/h`,
      });
    }
  }
  if (streams.hr) {
    panels.push({ key: "hr", label: "Heart rate", color: p.metric.hr, values: streams.hr, format: (v) => `${Math.round(v)} bpm` });
  }
  if (streams.power) {
    panels.push({
      key: "power",
      label: "Power",
      color: p.metric.power,
      values: rollingMean(streams.power, 5),
      format: (v) => `${Math.round(v)} W`,
    });
  }
  if (streams.cadence && sport !== "racket") {
    panels.push({
      key: "cadence",
      label: "Cadence",
      color: p.metric.cadence,
      values: rollingMean(streams.cadence.map((v) => (v === 0 ? null : v)), 5),
      format: (v) => `${Math.round(v)} ${onFoot ? "spm" : "rpm"}`,
    });
  }
  if (streams.alt && hasRoute(sport)) {
    panels.push({
      key: "alt",
      label: "Elevation",
      color: p.metric.alt,
      values: streams.alt,
      format: (v) => `${Math.round(v)} m`,
      area: true,
    });
  }
  return panels;
}

export function useXAxis(streams: Streams, sport: Sport, mode: XMode) {
  return useMemo(() => {
    const byDistance = mode === "distance" && Boolean(streams.dist) && hasRoute(sport);
    if (byDistance) {
      let last = 0;
      const xs = streams.dist!.map((d) => (last = d ?? last) / 1000);
      return { xs, byDistance, format: (v: number) => `${v.toFixed(v < 10 ? 2 : 1)} km` };
    }
    const xs = movingTime(streams).map((s) => s / 60);
    return { xs, byDistance, format: (v: number) => formatDuration(v * 60) };
  }, [streams, sport, mode]);
}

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
  const { xs, format: formatX } = useXAxis(streams, sport, mode);
  const panels = useMemo(() => buildPanels(streams, sport, palette), [streams, sport, palette]);

  const option = useMemo<EChartsOption>(() => {
    const axis = axisStyle(palette);
    const xMax = xs.at(-1) ?? 0;
    const allX = panels.map((_, i) => i);

    return {
      ...baseOption(palette),
      axisPointer: { link: [{ xAxisIndex: "all" }], lineStyle: { color: palette.muted, width: 1 } },
      tooltip: {
        ...(baseOption(palette).tooltip as object),
        trigger: "axis",
        axisPointer: { type: "line", animation: false },
        formatter: (params: unknown) => {
          const list = params as { dataIndex: number }[];
          const index = list[0]?.dataIndex;
          if (index === undefined) return "";
          const rows = panels
            .map((panel) => {
              const value = panel.values[index];
              if (value === null || value === undefined) return "";
              return `<div style="display:flex;align-items:center;gap:8px;justify-content:space-between">
                <span style="display:flex;align-items:center;gap:6px;color:${palette.textSecondary}">
                  <span style="width:12px;height:2px;background:${panel.color};display:inline-block"></span>${panel.label}
                </span>
                <b>${panel.format(value)}</b></div>`;
            })
            .join("");
          return `<div style="min-width:160px"><div style="color:${palette.muted};margin-bottom:4px">${formatX(xs[index])}</div>${rows}</div>`;
        },
      },
      grid: panels.map((_, i) => ({ left: 56, right: 16, top: 24 + i * PANEL_HEIGHT, height: PANEL_HEIGHT - 36 })),
      xAxis: panels.map((_, i) => ({
        type: "value",
        gridIndex: i,
        min: 0,
        max: xMax,
        ...axis,
        splitLine: { show: false },
        axisLabel: { ...axis.axisLabel, show: i === panels.length - 1, formatter: formatX },
      })),
      yAxis: panels.map((panel, i) => ({
        type: "value",
        gridIndex: i,
        scale: true,
        ...(panel.area ? {} : robustRange(panel.values, panel.key === "pace")),
        inverse: panel.inverse,
        name: panel.label,
        // On an inverted axis "end" is the bottom; the label always sits above the panel.
        nameLocation: panel.inverse ? "start" : "end",
        nameGap: 8,
        nameTextStyle: { color: palette.textSecondary, fontSize: 12, align: "left", padding: [0, 0, 0, -48] },
        ...axis,
        axisLine: { show: false },
        axisLabel: { ...axis.axisLabel, formatter: panel.axisFormat ?? ((v: number) => String(Math.round(v))) },
      })),
      dataZoom: [
        { type: "inside", xAxisIndex: allX, filterMode: "none" },
        {
          type: "slider",
          xAxisIndex: allX,
          filterMode: "none",
          height: 20,
          bottom: 12,
          borderColor: palette.grid,
          fillerColor: "rgba(128,128,128,0.12)",
          dataBackground: { lineStyle: { color: palette.axis }, areaStyle: { color: palette.grid } },
          labelFormatter: (value: number) => formatX(value),
          textStyle: { color: palette.muted },
        },
      ],
      series: panels.map((panel, i) => ({
        type: "line",
        clip: true,
        name: panel.label,
        xAxisIndex: i,
        yAxisIndex: i,
        data: xs.map((x, j) => [x, panel.values[j]]),
        showSymbol: false,
        connectNulls: false,
        sampling: "lttb",
        lineStyle: { width: 2, color: panel.color, cap: "round", join: "round" },
        itemStyle: { color: panel.color },
        areaStyle: panel.area ? { color: panel.color, opacity: 0.1 } : undefined,
        emphasis: { disabled: true },
      })),
    };
  }, [palette, panels, xs, formatX]);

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
