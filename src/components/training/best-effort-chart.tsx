"use client";

import { useMemo } from "react";
import { bestEffortOption } from "@/components/charts/best-effort-option";
import { ChartFrame, useDailyHeight } from "@/components/charts/chart-frame";
import { useChartPalette } from "@/components/charts/echart";
import { useTouch } from "@/hooks/use-touch";
import type { Effort, EffortSeries, EffortWindow } from "@/lib/metrics/best-efforts";

export function BestEffortChart({
  effort,
  series,
  window,
}: {
  effort: Effort;
  series: EffortSeries;
  window: EffortWindow;
}) {
  const palette = useChartPalette();
  const touch = useTouch();
  const height = useDailyHeight(200);
  const option = useMemo(
    () => bestEffortOption({ effort, series, window, palette, touch }),
    [effort, series, window, palette, touch],
  );
  return <ChartFrame option={option} height={height} zoom={false} fullscreen={false} />;
}
