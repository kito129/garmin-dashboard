"use client";

import { useMemo } from "react";
import { ChartFrame } from "@/components/charts/chart-frame";
import { useChartPalette } from "@/components/charts/echart";
import { splitBarsHeight, splitBarsOption, type SplitBarMetric } from "@/components/charts/splits-bars";
import { useTouch } from "@/hooks/use-touch";
import type { Sport } from "@/lib/metrics/sport";
import type { Split } from "@/lib/metrics/splits";

export function SplitsBarChart({ splits, sport, metric }: { splits: Split[]; sport: Sport; metric: SplitBarMetric }) {
  const palette = useChartPalette();
  const touch = useTouch();
  const option = useMemo(
    () => splitBarsOption({ splits, sport, metric, palette, touch }),
    [splits, sport, metric, palette, touch],
  );
  // The height follows the number of splits, not the screen; there is nothing to zoom.
  return <ChartFrame option={option} height={splitBarsHeight(splits.length)} zoom={false} fullscreen={false} />;
}
