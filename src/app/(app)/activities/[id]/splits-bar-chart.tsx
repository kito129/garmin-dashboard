"use client";

import { useMemo } from "react";
import { EChart, axisStyle, baseOption, useChartPalette, type EChartsOption } from "@/components/charts/echart";
import { tooltipRow } from "@/components/charts/stream-panels";
import type { Sport } from "@/lib/metrics/sport";
import { averageSpeedMps, type Split } from "@/lib/metrics/splits";
import { formatDistance, formatSportSpeed, paceSeconds } from "@/lib/metrics/units";

const ROW_HEIGHT = 28;
// Value labels at the bar ends stay readable up to this many splits; beyond, the tooltip carries them.
const MAX_LABELLED = 16;

export function SplitsBarChart({ splits, sport }: { splits: Split[]; sport: Sport }) {
  const palette = useChartPalette();
  const option = useMemo<EChartsOption>(() => {
    const axis = axisStyle(palette);
    const label = (s: Split) => formatSportSpeed(sport, s.avgSpeedMps);
    // Bar length is speed, so a longer bar is a faster split; the label shows pace for foot sports.
    const kmh = (s: Split) => (s.avgSpeedMps ?? 0) * 3.6;
    const averageMps = averageSpeedMps(splits);
    const labelled = splits.length <= MAX_LABELLED;

    return {
      ...baseOption(palette),
      grid: { left: 36, right: labelled ? 72 : 16, top: 24, bottom: 8 },
      tooltip: {
        ...(baseOption(palette).tooltip as object),
        trigger: "item",
        formatter: (params: unknown) => {
          const s = splits[(params as { dataIndex: number }).dataIndex];
          const pace = paceSeconds(s.avgSpeedMps);
          const delta =
            pace !== null && averageMps && sport !== "cycling"
              ? Math.round(pace - paceSeconds(averageMps)!)
              : null;
          return `<div style="color:${palette.muted}">Split ${s.index}${s.partial ? ` · ${formatDistance(s.distanceM)}` : ""}</div>${tooltipRow(
            palette.metric.speed,
            sport === "cycling" ? "Speed" : "Pace",
            label(s),
            palette,
          )}${delta !== null && delta !== 0 ? `<div style="color:${palette.muted}">${delta > 0 ? "+" : "−"}${Math.abs(delta)}s vs average</div>` : ""}`;
        },
      },
      xAxis: {
        type: "value",
        min: (v: { min: number }) => Math.max(0, Math.floor(v.min * 0.8)),
        ...axis,
        axisLabel: { show: false },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: splits.map((s) => String(s.index)),
        ...axis,
        axisLine: { show: false },
        splitLine: { show: false },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 18,
          data: splits.map((s) => ({
            value: kmh(s),
            itemStyle: { color: palette.metric.speed, opacity: s.partial ? 0.45 : 1, borderRadius: [0, 4, 4, 0] },
          })),
          label: labelled
            ? {
                show: true,
                position: "right",
                color: palette.textSecondary,
                fontSize: 11,
                formatter: (p: { dataIndex: number }) => label(splits[p.dataIndex]),
              }
            : undefined,
          markLine: averageMps
            ? {
                silent: true,
                symbol: "none",
                lineStyle: { color: palette.muted, type: "solid", width: 1 },
                // The y axis is inverted (split 1 on top), so "start" puts the label above the chart.
                label: {
                  position: "start",
                  rotate: 0,
                  color: palette.muted,
                  fontSize: 11,
                  formatter: `avg ${formatSportSpeed(sport, averageMps)}`,
                },
                data: [{ xAxis: averageMps * 3.6 }],
              }
            : undefined,
          emphasis: { disabled: true },
        },
      ],
    };
  }, [splits, sport, palette]);

  return <EChart option={option} height={Math.max(160, splits.length * ROW_HEIGHT + 40)} />;
}
