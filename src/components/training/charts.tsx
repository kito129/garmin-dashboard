"use client";

import { useMemo } from "react";
import { DailyChart } from "@/components/charts/daily-chart";
import { calendarOption } from "@/components/charts/calendar-option";
import { ChartFrame, useDailyHeight } from "@/components/charts/chart-frame";
import { useChartPalette, type EChartsOption } from "@/components/charts/echart";
import { useTouch } from "@/hooks/use-touch";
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
  fixedHeight = false,
}: {
  volume: VolumeData;
  metric: VolumeMetric;
  height?: number;
  // The legend only names the colors; a page with its own sport filter wants that.
  staticLegend?: boolean;
  // The caller already fits the height to its container: do not shorten it on a phone.
  fixedHeight?: boolean;
}) {
  const palette = useChartPalette();
  const { periods, bySport } = volume;
  // Memoized so a re-render with the same data does not rebuild the chart option.
  const series = useMemo(
    () =>
      SPORTS.filter((sport) => bySport[sport]?.some((v) => v > 0)).map((sport) => ({
        name: SPORT_LABELS[sport],
        values: bySport[sport]!.map((v) => (v > 0 ? v : null)),
        color: palette.sport[sport],
        type: "bar" as const,
        stack: "volume",
      })),
    [bySport, palette],
  );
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
      fixedHeight={fixedHeight}
    />
  );
}

const round = (v: number) => String(Math.round(v));
const FORM_GOAL = { value: 0, label: "" };

export function FitnessCharts({
  days,
  compact = false,
  height,
  fixedHeight = false,
}: {
  // Fitness, fatigue and form per day, already cut to the range shown.
  days: LoadDay[];
  // Compact draws fitness and fatigue only (no form chart).
  compact?: boolean;
  height?: number;
  // The caller already fits the height to its container: do not shorten it on a phone.
  fixedHeight?: boolean;
}) {
  const palette = useChartPalette();
  // Memoized so a re-render with the same data does not rebuild the chart options.
  const { dates, load, form } = useMemo(
    () => ({
      dates: days.map((d) => d.date),
      load: [
        { name: "Fitness (CTL)", values: days.map((d) => d.ctl), color: palette.training.fitness },
        { name: "Fatigue (ATL)", values: days.map((d) => d.atl), color: palette.training.fatigue },
      ],
      form: [{ name: "Form", values: days.map((d) => d.tsb), color: palette.training.form }],
    }),
    [days, palette],
  );
  if (!days.length) return <p className="text-sm text-muted-foreground">No training load recorded yet.</p>;

  return (
    <div className="flex flex-col gap-2">
      <DailyChart
        dates={dates}
        height={height ?? (compact ? 180 : 240)}
        fixedHeight={fixedHeight}
        min={0}
        format={round}
        series={load}
      />
      {!compact && (
        <>
          <p className="text-xs font-medium text-muted-foreground">Form (TSB = fitness − fatigue)</p>
          <DailyChart
            dates={dates}
            height={160}
            fixedHeight={fixedHeight}
            format={round}
            series={form}
            goal={FORM_GOAL}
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
  fixedHeight = false,
}: {
  calendar: CalendarData;
  from: string;
  to: string;
  height?: number;
  // The caller already fits the height to its container: do not shorten it on a phone.
  fixedHeight?: boolean;
}) {
  const palette = useChartPalette();
  const touch = useTouch();
  const phoneHeight = useDailyHeight(height);
  const frameHeight = fixedHeight ? height : phoneHeight;
  const option = useMemo<EChartsOption>(
    () => calendarOption({ calendar, from, to, palette, touch }),
    [calendar, from, to, palette, touch],
  );

  return <ChartFrame option={option} height={frameHeight} zoom={false} fullscreen={false} />;
}
