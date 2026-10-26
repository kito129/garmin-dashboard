"use client";

import { useMemo } from "react";
import { countBarOption, type CountBar } from "./count-bar-option";
import { EChart, useChartPalette } from "./echart";

export type { CountBar };

export function CountBarChart({
  bars,
  noun = "Workouts",
  height = 132,
}: {
  bars: CountBar[];
  noun?: string;
  height?: number;
}) {
  const palette = useChartPalette();
  const option = useMemo(
    () => countBarOption({ bars, color: palette.series[0], noun, palette }),
    [bars, noun, palette],
  );
  return <EChart option={option} height={height} />;
}
