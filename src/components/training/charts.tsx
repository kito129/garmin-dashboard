"use client";

import { format } from "date-fns";
import { useMemo } from "react";
import { DailyChart } from "@/components/charts/daily-chart";
import { EChart, baseOption, tooltipBase, useChartPalette, type EChartsOption } from "@/components/charts/echart";
import { tooltipRow } from "@/components/charts/stream-panels";
import { type Period, trainingLoadSeries, volumeByPeriod, type VolumeMetric } from "@/lib/metrics/load";
import { SPORT_LABELS, SPORTS } from "@/lib/metrics/sport";
import type { ActivityListItem } from "@/lib/queries/activities";

export const VOLUME_METRICS: Record<VolumeMetric, { label: string; format: (v: number) => string }> = {
  time: { label: "Time", format: (v) => `${v.toFixed(v < 10 ? 1 : 0)} h` },
  distance: { label: "Distance", format: (v) => `${Math.round(v)} km` },
  load: { label: "Training load", format: (v) => String(Math.round(v)) },
  elevation: { label: "Elevation", format: (v) => `${Math.round(v)} m` },
  count: { label: "Sessions", format: (v) => String(Math.round(v)) },
};

const today = () => format(new Date(), "yyyy-MM-dd");

// Stacked volume per sport; sports keep their fixed color and stacking order.
export function VolumeChart({
  activities,
  period,
  metric,
  from,
  height = 280,
  staticLegend = false,
}: {
  activities: ActivityListItem[];
  period: Period;
  metric: VolumeMetric;
  from: string;
  height?: number;
  // The legend only names the colors; a page with its own sport filter wants that.
  staticLegend?: boolean;
}) {
  const palette = useChartPalette();
  const { periods, bySport } = useMemo(
    () => volumeByPeriod(activities, period, metric, from, today()),
    [activities, period, metric, from],
  );
  const series = SPORTS.filter((sport) => bySport.get(sport)?.some((v) => v > 0)).map((sport) => ({
    name: SPORT_LABELS[sport],
    values: bySport.get(sport)!.map((v) => (v > 0 ? v : null)),
    color: palette.sport[sport],
    type: "bar" as const,
    stack: "volume",
  }));
  if (!series.length) {
    // Activities with none of this measure (distance of a yoga class) are not the same as none at all.
    const none = activities.length ? `No ${VOLUME_METRICS[metric].label.toLowerCase()} recorded in this range.` : "No activities in this range.";
    return <p className="text-muted-foreground text-sm">{none}</p>;
  }
  return <DailyChart dates={periods} series={series} format={VOLUME_METRICS[metric].format} min={0} height={height} staticLegend={staticLegend} />;
}

export function FitnessCharts({
  activities,
  from,
  compact = false,
  height,
}: {
  activities: ActivityListItem[];
  from: string;
  // Compact draws fitness and fatigue only (no form chart).
  compact?: boolean;
  height?: number;
}) {
  const palette = useChartPalette();
  const days = useMemo(() => trainingLoadSeries(activities, today()).filter((d) => d.date >= from), [activities, from]);
  if (!days.length) return <p className="text-muted-foreground text-sm">No training load recorded yet.</p>;
  const dates = days.map((d) => d.date);

  return (
    <div className="flex flex-col gap-2">
      <DailyChart
        dates={dates}
        height={height ?? (compact ? 180 : 240)}
        min={0}
        format={(v) => String(Math.round(v))}
        series={[
          { name: "Fitness (CTL)", values: days.map((d) => d.ctl), color: palette.series[0] },
          { name: "Fatigue (ATL)", values: days.map((d) => d.atl), color: palette.series[1] },
        ]}
      />
      {!compact && (
        <>
          <p className="text-muted-foreground text-xs font-medium">Form (TSB = fitness − fatigue)</p>
          <DailyChart
            dates={dates}
            height={160}
            format={(v) => String(Math.round(v))}
            series={[{ name: "Form", values: days.map((d) => d.tsb), color: palette.series[2] }]}
            goal={{ value: 0, label: "" }}
          />
        </>
      )}
    </div>
  );
}

// Calendar heatmap of daily training load: one sequential hue, light (little) to dark (a lot).
export function TrainingCalendar({ activities, from, height = 180 }: { activities: ActivityListItem[]; from: string; height?: number }) {
  const palette = useChartPalette();
  const option = useMemo<EChartsOption>(() => {
    const loads = new Map<string, number>();
    for (const a of activities) {
      const date = a.startLocal.slice(0, 10);
      if (date >= from) loads.set(date, (loads.get(date) ?? 0) + (a.trainingLoad ?? 0));
    }
    const data = [...loads.entries()];
    const max = Math.max(50, ...data.map(([, v]) => v));
    const dark = palette.surface !== "#ffffff";
    return {
      ...baseOption(palette),
      tooltip: {
        ...tooltipBase(palette),
        formatter: (params: unknown) => {
          const [date, load] = (params as { value: [string, number] }).value;
          return `${format(new Date(`${date}T12:00:00`), "EEE d MMM yyyy")}${tooltipRow(palette.series[0], "Training load", String(Math.round(load)), palette)}`;
        },
      },
      visualMap: {
        show: false,
        min: 0,
        max,
        inRange: { color: dark ? ["#184f95", "#3987e5", "#9ec5f4"] : ["#cde2fb", "#3987e5", "#104281"] },
      },
      calendar: {
        range: [from, today()],
        top: 24,
        left: 36,
        right: 8,
        cellSize: ["auto", 14],
        splitLine: { show: false },
        itemStyle: { color: dark ? "#232322" : "#f0efec", borderColor: palette.surface, borderWidth: 2 },
        dayLabel: { firstDay: 1, nameMap: ["S", "M", "T", "W", "T", "F", "S"], color: palette.muted, fontSize: 10 },
        monthLabel: { color: palette.muted, fontSize: 11 },
        yearLabel: { show: false },
      },
      series: [{ type: "heatmap", coordinateSystem: "calendar", data }],
    };
  }, [activities, from, palette]);

  return <EChart option={option} height={height} />;
}
