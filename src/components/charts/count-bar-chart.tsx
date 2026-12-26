"use client";

import { useMemo } from "react";
import type { CountBar } from "@/lib/metrics/frequency";
import { useTouch } from "@/hooks/use-touch";
import { ChartFrame, useDailyHeight } from "./chart-frame";
import { countBarOption } from "./count-bar-option";
import { useChartPalette } from "./echart";

export function CountBarChart({ bars }: { bars: CountBar[] }) {
  const palette = useChartPalette();
  const touch = useTouch();
  const option = useMemo(() => countBarOption({ bars, palette, touch }), [bars, palette, touch]);
  return <ChartFrame option={option} height={useDailyHeight(132)} zoom={false} fullscreen={false} />;
}
