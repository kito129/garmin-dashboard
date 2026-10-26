"use client";

import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/page-header";
import { BestEffortsCard } from "@/components/training/best-efforts-card";
import { FitnessCard } from "@/components/training/fitness-card";
import { RangeSelect } from "@/components/training/range-select";
import { WorkoutFrequency } from "@/components/training/workout-frequency";
import {
  FitnessCharts,
  TrainingCalendar,
  VOLUME_METRICS,
  VolumeChart,
} from "@/components/training/charts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { getJson } from "@/lib/api";
import { todayLocal } from "@/lib/dates";
import type { Period, VolumeMetric } from "@/lib/metrics/load";
import { type RangeKey, rangeStart } from "@/lib/metrics/range";
import type { ActivityListItem } from "@/lib/queries/activities";

export function TrendsView() {
  const [range, setRange] = useLocalStorage<RangeKey>("trends.range", "6");
  const [period, setPeriod] = useLocalStorage<Period>("trends.period", "week");
  const [metric, setMetric] = useLocalStorage<VolumeMetric>("trends.metric", "time");
  const { data = [], isLoading } = useQuery({
    queryKey: ["activities"],
    queryFn: () => getJson<ActivityListItem[]>("/api/activities"),
  });

  const from = rangeStart(range, data, todayLocal());
  const inRange = data.filter((a) => a.startLocal >= from);

  return (
    <>
      <PageHeader title="Trends" description="Training volume, load and progress over time" />
      <div className="flex flex-col gap-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <RangeSelect value={range} onChange={setRange} />
          <ToggleGroup type="single" variant="outline" size="sm" value={period} onValueChange={(v) => v && setPeriod(v as Period)} aria-label="Group by">
            <ToggleGroupItem value="week">Weekly</ToggleGroupItem>
            <ToggleGroupItem value="month">Monthly</ToggleGroupItem>
          </ToggleGroup>
          <Select value={metric} onValueChange={(value) => setMetric(value as VolumeMetric)}>
            <SelectTrigger className="w-40" aria-label="Measure">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(VOLUME_METRICS).map(([key, { label }]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <Skeleton className="h-96 w-full" />
        ) : (
          <>
            <Card>
              <CardHeader>
                <CardTitle>{VOLUME_METRICS[metric].label} per {period} by sport</CardTitle>
              </CardHeader>
              <CardContent>
                <VolumeChart activities={inRange} period={period} metric={metric} from={from} />
              </CardContent>
            </Card>

            <div className="grid gap-4 xl:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Fitness, fatigue and form</CardTitle>
                  <CardDescription>
                    42-day and 7-day weighted averages of Garmin&apos;s training load; form is yesterday&apos;s fitness minus fatigue.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <FitnessCharts activities={data} from={from} />
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle>Training calendar</CardTitle>
                  <CardDescription>Daily training load, darker is more; how often you train, below.</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <TrainingCalendar activities={inRange} from={from} height={range === "all" || range === "12" ? 220 : 180} />
                  <WorkoutFrequency activities={inRange} from={from} />
                </CardContent>
              </Card>
            </div>

            <FitnessCard />

            <BestEffortsCard activities={data} />
          </>
        )}
      </div>
    </>
  );
}
