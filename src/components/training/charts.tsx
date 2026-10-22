"use client";

import { format } from "date-fns";
import { useMemo } from "react";
import { DailyChart } from "@/components/charts/daily-chart";
import { EChart, axisStyle, baseOption, useChartPalette, type EChartsOption } from "@/components/charts/echart";
import { robustRange, tooltipRow } from "@/components/charts/stream-panels";
import { addDays } from "@/lib/dates";
import { type Period, trainingLoadSeries, volumeByPeriod, type VolumeMetric } from "@/lib/metrics/load";
import { SPORT_LABELS, SPORTS } from "@/lib/metrics/sport";
import { formatDuration, formatPace } from "@/lib/metrics/units";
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
}: {
  activities: ActivityListItem[];
  period: Period;
  metric: VolumeMetric;
  from: string;
  height?: number;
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
  if (!series.length) return <p className="text-muted-foreground text-sm">No activities in this range.</p>;
  return <DailyChart dates={periods} series={series} format={VOLUME_METRICS[metric].format} min={0} height={height} />;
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
        ...(baseOption(palette).tooltip as object),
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

const EFFORTS = [
  { key: "best1k", label: "1 km", meters: 1000 },
  { key: "best5k", label: "5 km", meters: 5000 },
  { key: "best10k", label: "10 km", meters: 10_000 },
  { key: "bestHalf", label: "Half marathon", meters: 21_098 },
] as const;

export function personalBests(activities: ActivityListItem[]) {
  return EFFORTS.map((effort) => {
    const best = activities
      .filter((a) => a[effort.key])
      .reduce<ActivityListItem | null>((b, a) => (!b || a[effort.key]! < b[effort.key]! ? a : b), null);
    return { ...effort, best, seconds: best ? best[effort.key]! : null };
  });
}

// Every run's best time over a distance (dots) and the best-so-far line, one small chart per distance.
export function BestEffortChart({
  activities,
  effortKey,
  from,
  height = 200,
}: {
  activities: ActivityListItem[];
  effortKey: (typeof EFFORTS)[number]["key"];
  // Shared x range, so small multiples line up by date.
  from: string;
  height?: number;
}) {
  const palette = useChartPalette();
  const effort = EFFORTS.find((e) => e.key === effortKey)!;
  const option = useMemo<EChartsOption>(() => {
    const points = activities
      .filter((a) => a[effortKey])
      .map((a) => ({ t: new Date(a.startLocal.replace(" ", "T")).getTime(), s: a[effortKey]!, name: a.name ?? "" }))
      .sort((a, b) => a.t - b.t);
    const record = points.reduce<[number, number][]>(
      (line, p) => [...line, [p.t, Math.min(p.s, line.at(-1)?.[1] ?? Infinity)]],
      [],
    );
    const axis = axisStyle(palette);
    return {
      ...baseOption(palette),
      grid: { left: 48, right: 16, top: 12, bottom: 28 },
      tooltip: {
        ...(baseOption(palette).tooltip as object),
        trigger: "item",
        formatter: (params: unknown) => {
          const { dataIndex, seriesIndex } = params as { dataIndex: number; seriesIndex: number };
          if (seriesIndex !== 0) return "";
          const p = points[dataIndex];
          return `<div style="color:${palette.muted}">${format(p.t, "d MMM yyyy")}</div>${tooltipRow(palette.series[0], effort.label, `${formatDuration(p.s)} (${formatPace(effort.meters / p.s)})`, palette)}`;
        },
      },
      xAxis: {
        type: "time",
        min: new Date(`${from}T00:00:00`).getTime(),
        max: new Date(`${today()}T23:59:59`).getTime(),
        ...axis,
        splitLine: { show: false },
        axisLabel: { ...axis.axisLabel, hideOverlap: true, formatter: { year: "{yyyy}", month: "{MMM}", day: "{d} {MMM}" } },
      },
      yAxis: {
        type: "value",
        inverse: true,
        ...robustRange(points.map((p) => p.s), true),
        ...axis,
        axisLine: { show: false },
        axisLabel: { ...axis.axisLabel, formatter: formatDuration },
      },
      series: [
        {
          type: "scatter",
          data: points.map((p) => [p.t, p.s]),
          symbolSize: 8,
          itemStyle: { color: palette.series[0], borderColor: palette.surface, borderWidth: 2 },
        },
        { type: "line", step: "end", data: record, showSymbol: false, silent: true, lineStyle: { width: 2, color: palette.series[1] } },
      ],
    };
  }, [activities, effortKey, effort, palette, from]);
  return <EChart option={option} height={height} />;
}

export function rangeStart(months: number | null, activities: ActivityListItem[]): string {
  if (months === null) {
    const first = activities.at(-1)?.startLocal.slice(0, 10);
    return first ?? addDays(today(), -365);
  }
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  return format(d, "yyyy-MM-dd");
}
