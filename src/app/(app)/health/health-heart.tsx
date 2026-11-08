"use client";

import { useQuery } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { useMemo, useState } from "react";
import { DailyChart } from "@/components/charts/daily-chart";
import {
  EChart,
  axisStyle,
  baseOption,
  tooltipBase,
  useChartPalette,
  type EChartsOption,
} from "@/components/charts/echart";
import { tooltipRow } from "@/components/charts/stream-panels";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchJson } from "@/lib/api";
import type { HealthDay } from "@/lib/queries/health";
import { ChartCard, int, values } from "./health-helpers";

export type DayDetail = {
  date: string;
  restingHr: number | null;
  heartRate: [number, number][];
  hrv: { time: string; value: number }[];
};

export function IntradayHeart({ date }: { date: string }) {
  const palette = useChartPalette();
  const { data, isLoading, error } = useQuery({
    queryKey: ["health-day", date],
    queryFn: () => fetchJson<DayDetail>(`/api/health/day?date=${date}`),
    staleTime: 10 * 60_000,
  });

  const option = useMemo<EChartsOption | null>(() => {
    if (!data?.heartRate.length) return null;
    const axis = axisStyle(palette);
    return {
      ...baseOption(palette),
      grid: { left: 48, right: 16, top: 16, bottom: 28 },
      tooltip: {
        ...tooltipBase(palette),
        trigger: "axis",
        formatter: (params: unknown) => {
          const [p] = params as { value: [number, number] }[];
          return p
            ? `${format(p.value[0], "HH:mm")}${tooltipRow(palette.metric.hr, "Heart rate", `${p.value[1]} bpm`, palette)}`
            : "";
        },
      },
      xAxis: {
        type: "time",
        ...axis,
        splitLine: { show: false },
        axisLabel: { ...axis.axisLabel, formatter: "{HH}:{mm}" },
      },
      yAxis: { type: "value", scale: true, ...axis, axisLine: { show: false } },
      series: [
        {
          type: "line",
          data: data.heartRate,
          showSymbol: false,
          lineStyle: { width: 1.5, color: palette.metric.hr },
          itemStyle: { color: palette.metric.hr },
          markLine: data.restingHr
            ? {
                silent: true,
                symbol: "none",
                lineStyle: { color: palette.muted, type: "solid", width: 1 },
                label: { formatter: `Resting ${data.restingHr}`, color: palette.muted, position: "insideEndTop" },
                data: [{ yAxis: data.restingHr }],
              }
            : undefined,
        },
      ],
    };
  }, [data, palette]);

  if (isLoading) return <Skeleton className="h-[240px] w-full" />;
  if (error)
    return <p className="text-sm text-destructive">Could not load this day from Garmin: {String(error.message)}</p>;
  if (!option) return <p className="text-sm text-muted-foreground">No heart rate recorded on this day.</p>;
  return <EChart option={option} height={240} />;
}

export function Heart({ days }: { days: HealthDay[] }) {
  const palette = useChartPalette();
  const dates = days.map((d) => d.date);
  const [day, setDay] = useState(() => format(subDays(new Date(), 1), "yyyy-MM-dd"));

  return (
    <div className="flex flex-col gap-4">
      {/* Daily max HR includes workouts and would flatten the resting trend, so it is not drawn here. */}
      <ChartCard title="Resting heart rate" description="Beats per minute, from Garmin's daily summary">
        <DailyChart
          dates={dates}
          height={280}
          format={int}
          series={[{ name: "Resting HR", values: values(days, "restingHr"), color: palette.metric.hr }]}
        />
      </ChartCard>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Heart rate through the day</CardTitle>
            <CardDescription>Loaded live from Garmin for the chosen day</CardDescription>
          </div>
          <Input
            type="date"
            value={day}
            max={format(new Date(), "yyyy-MM-dd")}
            onChange={(event) => event.target.value && setDay(event.target.value)}
            className="w-44"
            aria-label="Day"
          />
        </CardHeader>
        <CardContent>
          <IntradayHeart date={day} />
        </CardContent>
      </Card>
    </div>
  );
}
