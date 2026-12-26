"use client";

import { useMemo } from "react";
import { useTouch } from "@/hooks/use-touch";
import { barsLineOption } from "./bars-line-option";
import { ChartFrame, useDailyHeight } from "./chart-frame";
import { useChartPalette } from "./echart";

// `input` should be memoized by the caller, or the option is rebuilt on every render.
export function BarsLineChart({
  input,
  height = 220,
}: {
  input: Omit<Parameters<typeof barsLineOption>[0], "palette" | "touch">;
  height?: number;
}) {
  const palette = useChartPalette();
  const touch = useTouch();
  const frameHeight = useDailyHeight(height);
  const option = useMemo(() => barsLineOption({ ...input, palette, touch }), [input, palette, touch]);
  return <ChartFrame option={option} height={frameHeight} zoom={false} fullscreen={false} />;
}
