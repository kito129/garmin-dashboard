"use client";

import { useMemo } from "react";
import { bestEffortOption } from "@/components/charts/best-effort-option";
import { EChart, useChartPalette } from "@/components/charts/echart";
import type { Effort, EffortSeries, EffortWindow } from "@/lib/metrics/best-efforts";

export function BestEffortChart({
  effort,
  series,
  window,
  height = 200,
}: {
  effort: Effort;
  series: EffortSeries;
  window: EffortWindow;
  height?: number;
}) {
  const palette = useChartPalette();
  const option = useMemo(() => bestEffortOption({ effort, series, window, palette }), [effort, series, window, palette]);
  return <EChart option={option} height={height} />;
}
