"use client";

import { useMemo } from "react";
import { useTouch } from "@/hooks/use-touch";
import type { CountBar } from "@/lib/metrics/frequency";
import { ChartFrame, useDailyHeight } from "./chart-frame";
import { countBarOption } from "./count-bar-option";
import { useChartPalette } from "./echart";

export function CountBarChart({ bars }: { bars: CountBar[] }) {
  const palette = useChartPalette();
  const touch = useTouch();
  const frameHeight = useDailyHeight(132);
  const option = useMemo(() => countBarOption({ bars, palette, touch }), [bars, palette, touch]);
  return <ChartFrame option={option} height={frameHeight} zoom={false} fullscreen={false} />;
}
