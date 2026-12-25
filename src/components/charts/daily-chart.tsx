"use client";

import { useMemo } from "react";
import { useTouch } from "@/hooks/use-touch";
import { ChartFrame, useDailyHeight } from "./chart-frame";
import { dailyOption, type Band, type DailySeries } from "./daily-option";
import { useChartPalette, type EChartsOption } from "./echart";

export type { Band, DailySeries };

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
  fixedHeight = false,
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
  // The caller already fits the height to its container: do not shorten it on a phone.
  fixedHeight?: boolean;
}) {
  const palette = useChartPalette();

  const touch = useTouch();
  const phoneHeight = useDailyHeight(height);
  const frameHeight = fixedHeight ? height : phoneHeight;

  const option = useMemo<EChartsOption>(
    () => dailyOption({ palette, dates, series, band, format: formatValue, min, max, goal, staticLegend, touch }),
    [palette, dates, series, band, formatValue, min, max, goal, staticLegend, touch],
  );

  return <ChartFrame option={option} height={frameHeight} zoom={false} fullscreen={false} />;
}
