"use client";

import { format } from "date-fns";
import { useMemo } from "react";
import { DailyChart } from "@/components/charts/daily-chart";
import { EChart, baseOption, tooltipBase, useChartPalette, type EChartsOption } from "@/components/charts/echart";
import { tooltipRow } from "@/components/charts/stream-panels";
import type { LoadDay, VolumeMetric } from "@/lib/metrics/load";
import { SPORT_LABELS, SPORTS } from "@/lib/metrics/sport";
import type { CalendarData, VolumeData } from "@/lib/contract/training";

export const VOLUME_METRICS: Record<VolumeMetric, { label: string; format: (v: number) => string }> = {
  time: { label: "Time", format: (v) => `${v.toFixed(v < 10 ? 1 : 0)} h` },
  distance: { label: "Distance", format: (v) => `${Math.round(v)} km` },
  load: { label: "Training load", format: (v) => String(Math.round(v)) },
  elevation: { label: "Elevation", format: (v) => `${Math.round(v)} m` },
  count: { label: "Sessions", format: (v) => String(Math.round(v)) },
};

// Stacked volume per sport; sports keep their fixed color and stacking order.
export function VolumeChart({
  volume,
  metric,
  height = 280,
  staticLegend = false,
}: {
  volume: VolumeData;
  metric: VolumeMetric;
  height?: number;
  // The legend only names the colors; a page with its own sport filter wants that.
  staticLegend?: boolean;
}) {
  const palette = useChartPalette();
  const { periods, bySport } = volume;
  const series = SPORTS.filter((sport) => bySport[sport]?.some((v) => v > 0)).map((sport) => ({
    name: SPORT_LABELS[sport],
    values: bySport[sport]!.map((v) => (v > 0 ? v : null)),
    color: palette.sport[sport],
    type: "bar" as const,
    stack: "volume",
  }));
  if (!series.length) {
    // Activities with none of this measure (distance of a yoga class) are not the same as none at all.
    const none = volume.count
      ? `No ${VOLUME_METRICS[metric].label.toLowerCase()} recorded in this range.`
      : "No activities in this range.";
    return <p className="text-sm text-muted-foreground">{none}</p>;
  }
  return (
    <DailyChart
      dates={periods}
      series={series}
      format={VOLUME_METRICS[metric].format}
      min={0}
      height={height}
      staticLegend={staticLegend}
    />
  );
}

export function FitnessCharts({
  days,
  compact = false,
  height,
}: {
  // Fitness, fatigue and form per day, already cut to the range shown.
  days: LoadDay[];
  // Compact draws fitness and fatigue only (no form chart).
  compact?: boolean;
  height?: number;
}) {
  const palette = useChartPalette();
  if (!days.length) return <p className="text-sm text-muted-foreground">No training load recorded yet.</p>;
  const dates = days.map((d) => d.date);

  return (
    <div className="flex flex-col gap-2">
      <DailyChart
        dates={dates}
        height={height ?? (compact ? 180 : 240)}
        min={0}
        format={(v) => String(Math.round(v))}
        series={[
          { name: "Fitness (CTL)", values: days.map((d) => d.ctl), color: palette.training.fitness },
          { name: "Fatigue (ATL)", values: days.map((d) => d.atl), color: palette.training.fatigue },
        ]}
      />
      {!compact && (
        <>
          <p className="text-xs font-medium text-muted-foreground">Form (TSB = fitness − fatigue)</p>
          <DailyChart
            dates={dates}
            height={160}
            format={(v) => String(Math.round(v))}
            series={[{ name: "Form", values: days.map((d) => d.tsb), color: palette.training.form }]}
            goal={{ value: 0, label: "" }}
          />
        </>
      )}
    </div>
  );
}

// Calendar heatmap of daily training load: one sequential hue, light (little) to dark (a lot).
export function TrainingCalendar({
  calendar,
  from,
  to,
  height = 180,
}: {
  calendar: CalendarData;
  from: string;
  to: string;
  height?: number;
}) {
  const palette = useChartPalette();
  const option = useMemo<EChartsOption>(() => {
    const { days: data, max } = calendar;
    return {
      ...baseOption(palette),
      tooltip: {
        ...tooltipBase(palette),
        formatter: (params: unknown) => {
          const [date, load] = (params as { value: [string, number] }).value;
          return `${format(new Date(`${date}T12:00:00`), "EEE d MMM yyyy")}${tooltipRow(palette.heatmap.ramp[1], "Training load", String(Math.round(load)), palette)}`;
        },
      },
      visualMap: {
        show: false,
        min: 0,
        max,
        inRange: { color: palette.heatmap.ramp },
      },
      calendar: {
        range: [from, to],
        top: 24,
        left: 36,
        right: 8,
        cellSize: ["auto", 14],
        splitLine: { show: false },
        itemStyle: { color: palette.heatmap.empty, borderColor: palette.surface, borderWidth: 2 },
        dayLabel: { firstDay: 1, nameMap: ["S", "M", "T", "W", "T", "F", "S"], color: palette.muted, fontSize: 10 },
        monthLabel: { color: palette.muted, fontSize: 11 },
        yearLabel: { show: false },
      },
      series: [{ type: "heatmap", coordinateSystem: "calendar", data }],
    };
  }, [calendar, from, to, palette]);

  return <EChart option={option} height={height} />;
}
