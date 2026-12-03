"use client";

import { useMemo } from "react";
import { barsLineOption } from "./bars-line-option";
import { EChart, useChartPalette } from "./echart";

// `input` should be memoized by the caller, or the option is rebuilt on every render.
export function BarsLineChart({
  input,
  height = 220,
}: {
  input: Omit<Parameters<typeof barsLineOption>[0], "palette">;
  height?: number;
}) {
  const palette = useChartPalette();
  const option = useMemo(() => barsLineOption({ ...input, palette }), [input, palette]);
  return <EChart option={option} height={height} />;
}
