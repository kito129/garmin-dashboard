"use client";

import { format } from "date-fns";
import { useMemo } from "react";
import { EChart, axisStyle, baseOption, tooltipBase, useChartPalette, type EChartsOption } from "./echart";
import { tooltipRow } from "./stream-panels";

type Values = (number | null)[];

export type DailySeries = {
  name: string;
  values: Values;
  color: string;
  type?: "line" | "bar";
  stack?: string;
};

export type Band = { name: string; low: Values; high: Values; color: string };

const dayLabel = (date: string) => format(new Date(`${date}T12:00:00`), "d MMM");
const dayTitle = (date: string) => format(new Date(`${date}T12:00:00`), "EEE d MMM yyyy");

// One measure over days on a single y axis: lines, bars or stacked bars, plus an optional
// reference band (e.g. the HRV baseline). Two measures with different units get two charts.
export function DailyChart({
  dates,
  series,
  band,
  format: formatValue,
  height = 220,
  min,
  max,
  goal,
  staticLegend = false,
}: {
  dates: string[];
  series: DailySeries[];
  band?: Band;
  format: (v: number) => string;
  height?: number;
  min?: number;
  max?: number;
  goal?: { value: number; label: string };
  // The legend is only a color key: clicking an entry does not hide its series.
  staticLegend?: boolean;
}) {
  const palette = useChartPalette();

  const option = useMemo<EChartsOption>(() => {
    const axis = axisStyle(palette);
    const showLegend = series.length + (band ? 1 : 0) >= 2;
    const stackTops = new Map<string, number>();
    series.forEach((s, i) => s.stack && stackTops.set(s.stack, i));
    // Past about two months a bar is a few pixels wide and the gap border would cover it.
    const stackGap = dates.length <= 60;

    const bandSeries = band
      ? [
          {
            type: "line",
            name: `${band.name} low`,
            data: band.low,
            stack: "band",
            lineStyle: { opacity: 0 },
            symbol: "none",
            silent: true,
            tooltip: { show: false },
          },
          {
            type: "line",
            name: band.name,
            data: band.high.map((h, i) => (h === null || band.low[i] === null ? null : h - band.low[i]!)),
            stack: "band",
            lineStyle: { opacity: 0 },
            symbol: "none",
            itemStyle: { color: band.color, opacity: 0.4 },
            areaStyle: { color: band.color, opacity: 0.12 },
            silent: true,
          },
        ]
      : [];

    return {
      ...baseOption(palette),
      grid: { left: 48, right: 16, top: showLegend ? 36 : 16, bottom: 28 },
      legend: showLegend
        ? {
            top: 0,
            left: 0,
            itemWidth: 12,
            itemHeight: 8,
            selectedMode: !staticLegend,
            textStyle: { color: palette.textSecondary, fontSize: 12 },
            data: [...series.map((s) => s.name), ...(band ? [band.name] : [])],
          }
        : undefined,
      tooltip: {
        ...tooltipBase(palette),
        trigger: "axis",
        axisPointer: {
          type: series.some((s) => s.type === "bar") ? "shadow" : "line",
          lineStyle: { color: palette.muted },
        },
        formatter: (params: unknown) => {
          const list = params as { dataIndex: number }[];
          const index = list[0]?.dataIndex;
          if (index === undefined) return "";
          const rows = series
            .map((s) =>
              s.values[index] === null ? "" : tooltipRow(s.color, s.name, formatValue(s.values[index]!), palette),
            )
            .join("");
          const bandRow =
            band && band.low[index] !== null && band.high[index] !== null
              ? tooltipRow(
                  band.color,
                  band.name,
                  `${formatValue(band.low[index]!)}–${formatValue(band.high[index]!)}`,
                  palette,
                )
              : "";
          return `<div style="min-width:170px"><div style="color:${palette.muted};margin-bottom:4px">${dayTitle(dates[index])}</div>${rows}${bandRow || (rows ? "" : "No data")}</div>`;
        },
      },
      xAxis: {
        type: "category",
        data: dates,
        ...axis,
        splitLine: { show: false },
        axisLabel: { ...axis.axisLabel, formatter: dayLabel, hideOverlap: true },
      },
      yAxis: {
        type: "value",
        scale: min === undefined,
        min,
        max,
        // A fixed 0-100 scale (scores, Body Battery) reads best in quarters.
        ...(min === 0 && max === 100 ? { interval: 25 } : { splitNumber: 3 }),
        ...axis,
        axisLine: { show: false },
        axisLabel: { ...axis.axisLabel, formatter: (v: number) => formatValue(v) },
      },
      series: [
        ...bandSeries,
        ...series.map((s, i) => {
          const isBar = s.type === "bar";
          const isTop = !s.stack || stackTops.get(s.stack) === i;
          return {
            type: isBar ? "bar" : "line",
            name: s.name,
            data: s.values,
            stack: s.stack,
            barMaxWidth: 24,
            showSymbol: !isBar && dates.length <= 45,
            symbolSize: 6,
            connectNulls: false,
            lineStyle: { width: 2, color: s.color },
            itemStyle: {
              color: s.color,
              // Rounded data end only on the top of a stack; a surface-colored edge keeps a gap
              // between stacked segments instead of an outline.
              borderRadius: isBar && isTop ? [4, 4, 0, 0] : 0,
              borderColor: isBar && s.stack && stackGap ? palette.surface : undefined,
              borderWidth: isBar && s.stack && stackGap ? 1 : 0,
            },
            markLine:
              goal && i === 0
                ? {
                    silent: true,
                    symbol: "none",
                    lineStyle: { color: palette.muted, type: "solid", width: 1 },
                    label: { color: palette.muted, formatter: goal.label, position: "insideEndTop", fontSize: 11 },
                    data: [{ yAxis: goal.value }],
                  }
                : undefined,
            emphasis: { disabled: true },
          };
        }),
      ],
    };
  }, [palette, dates, series, band, formatValue, min, max, goal, staticLegend]);

  return <EChart option={option} height={height} />;
}
