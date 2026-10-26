"use client";

import { useMemo } from "react";
import type { CountBar } from "@/lib/metrics/frequency";
import { countBarOption } from "./count-bar-option";
import { EChart, useChartPalette } from "./echart";

export function CountBarChart({ bars }: { bars: CountBar[] }) {
  const palette = useChartPalette();
  const option = useMemo(() => countBarOption({ bars, palette }), [bars, palette]);
  return <EChart option={option} height={132} />;
}
