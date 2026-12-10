"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { EChart, useChartPalette } from "@/components/charts/echart";
import { scatterColors, scatterOption } from "@/components/charts/scatter-option";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { scatterQuery } from "@/hooks/use-analysis";
import { errorToast } from "@/lib/api";
import type { RangeParams, RunFieldKey } from "@/lib/contract/analysis";
import { formatField } from "./format-field";

// One y field (or two) against x, with the fit and, over time, the trend. A new range keeps the old
// chart on screen, paled, until the new one arrives. `easyOnly` keeps the easy runs.
export function ScatterCard({
  x,
  ys,
  params,
  title,
  description,
  height = 280,
  easyOnly,
}: {
  x: RunFieldKey;
  ys: RunFieldKey[];
  params: RangeParams;
  title: string;
  description?: string;
  height?: number;
  easyOnly?: boolean;
}) {
  const palette = useChartPalette();
  const { data, error, isPlaceholderData } = useQuery(scatterQuery({ ...params, x, ys, easyOnly }));
  const option = useMemo(
    () =>
      data
        ? scatterOption({
            data,
            colors: scatterColors(
              data.series.map((s) => s.field),
              palette,
            ),
            palette,
            format: formatField,
          })
        : null,
    [data, palette],
  );
  const empty = data !== undefined && data.series.every((s) => s.points.length === 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      {error && !data ? (
        <CardContent className="py-12 text-center text-sm text-muted-foreground">
          {errorToast(error).message}
        </CardContent>
      ) : !option ? (
        <CardContent>
          <Skeleton style={{ height }} className="w-full" />
        </CardContent>
      ) : empty ? (
        <CardContent className="py-12 text-center text-sm text-muted-foreground">
          No runs with these fields in this range
        </CardContent>
      ) : (
        <CardContent className={isPlaceholderData ? "opacity-60 transition-opacity" : "transition-opacity"}>
          <EChart option={option} height={height} />
        </CardContent>
      )}
    </Card>
  );
}
