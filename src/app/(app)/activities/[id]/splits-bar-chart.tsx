"use client";

import { useMemo } from "react";
import { EChart, useChartPalette } from "@/components/charts/echart";
import { splitBarsHeight, splitBarsOption, type SplitBarMetric } from "@/components/charts/splits-bars";
import type { Sport } from "@/lib/metrics/sport";
import type { Split } from "@/lib/metrics/splits";

export function SplitsBarChart({ splits, sport, metric }: { splits: Split[]; sport: Sport; metric: SplitBarMetric }) {
  const palette = useChartPalette();
  const option = useMemo(() => splitBarsOption({ splits, sport, metric, palette }), [splits, sport, metric, palette]);
  return <EChart option={option} height={splitBarsHeight(splits.length)} />;
}
