"use client";

import { useQuery } from "@tanstack/react-query";
import { format, subDays } from "date-fns";
import { useMemo, useState } from "react";
import { ChartFrame, useDailyHeight } from "@/components/charts/chart-frame";
import { DailyChart } from "@/components/charts/daily-chart";
import { useChartPalette, type EChartsOption } from "@/components/charts/echart";
import { heartOption } from "@/components/charts/heart-option";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { healthDayQuery } from "@/hooks/use-health";
import { useTouch } from "@/hooks/use-touch";
import type { HealthDay } from "@/lib/contract/health";
import { ChartCard, int, values } from "./health-helpers";

export function IntradayHeart({ date }: { date: string }) {
  const palette = useChartPalette();
  const { data, isLoading, error } = useQuery(healthDayQuery(date));

  const touch = useTouch();
  const height = useDailyHeight(240);

  const option = useMemo<EChartsOption | null>(
    () =>
      data?.heartRate.length
        ? heartOption({ palette, heartRate: data.heartRate, restingHr: data.restingHr, touch })
        : null,
    [data, palette, touch],
  );

  if (isLoading) return <Skeleton className="w-full" style={{ height }} />;
  if (error)
    return <p className="text-sm text-destructive">Could not load this day from Garmin: {String(error.message)}</p>;
  if (!option) return <p className="text-sm text-muted-foreground">No heart rate recorded on this day.</p>;
  return <ChartFrame option={option} height={height} zoom={false} fullscreen={false} />;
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
