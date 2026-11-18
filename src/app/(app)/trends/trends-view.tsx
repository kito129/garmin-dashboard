"use client";

import { useQuery } from "@tanstack/react-query";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { BestEffortsCard } from "@/components/training/best-efforts-card";
import { FitnessCard } from "@/components/training/fitness-card";
import { RangeSelect } from "@/components/training/range-select";
import { SportSelect } from "@/components/training/sport-select";
import { WorkoutFrequency } from "@/components/training/workout-frequency";
import { FitnessCharts, TrainingCalendar, VOLUME_METRICS, VolumeChart } from "@/components/training/charts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useActivities } from "@/hooks/use-activities";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { trendsQuery } from "@/hooks/use-trends";
import { errorToast } from "@/lib/api";
import { todayLocal } from "@/lib/dates";
import type { Period, VolumeMetric } from "@/lib/metrics/load";
import { type RangeKey, rangeFrom } from "@/lib/metrics/range";
import { isSportFilter, SPORT_LABELS } from "@/lib/metrics/sport";

export function TrendsView() {
  const [range, setRange] = useLocalStorage<RangeKey>("trends.range", "6");
  const [storedSport, setSport] = useLocalStorage<string>("trends.sport", "all");
  const [period, setPeriod] = useLocalStorage<Period>("trends.period", "week");
  const [metric, setMetric] = useLocalStorage<VolumeMetric>("trends.metric", "time");
  // Only the best efforts card still reads the whole list.
  const { data: activities = [], isLoading: activitiesLoading } = useActivities();
  const today = todayLocal();
  // The sport filter covers what is counted per sport or per day; fitness, fatigue and form and the
  // running cards keep their own scope.
  const sport = isSportFilter(storedSport) ? storedSport : "all";
  const { data, error, isPlaceholderData } = useQuery(
    trendsQuery({ from: rangeFrom(range, today), to: today, sport, period, metric }),
  );

  return (
    <>
      <PageHeader title="Trends" description="Training volume, load and progress over time" />
      <div className="flex flex-col gap-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <RangeSelect value={range} onChange={setRange} />
          <SportSelect value={sport} onChange={setSport} sports={data?.sports ?? []} />
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={period}
            onValueChange={(v) => v && setPeriod(v as Period)}
            aria-label="Group by"
          >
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

        {error && data === undefined ? (
          <EmptyState icon={SearchX} title="Could not load the trends">
            {errorToast(error).message}
          </EmptyState>
        ) : !data || activitiesLoading ? (
          <Skeleton className="h-96 w-full" />
        ) : (
          <>
            <div
              className={
                isPlaceholderData
                  ? "flex flex-col gap-4 opacity-60 transition-opacity"
                  : "flex flex-col gap-4 transition-opacity"
              }
            >
              <Card>
                <CardHeader>
                  <CardTitle>
                    {VOLUME_METRICS[metric].label} per {period}
                    {sport === "all" ? " by sport" : ` · ${SPORT_LABELS[sport]}`}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <VolumeChart volume={data.volume} metric={metric} staticLegend />
                </CardContent>
              </Card>

              <div className="grid gap-4 xl:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Fitness, fatigue and form</CardTitle>
                    <CardDescription>
                      42-day and 7-day weighted averages of Garmin&apos;s training load across all sports; form is
                      yesterday&apos;s fitness minus fatigue.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <FitnessCharts days={data.load} />
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>Training calendar</CardTitle>
                    <CardDescription>Daily training load, darker is more; how often you train, below.</CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-4">
                    <TrainingCalendar
                      calendar={data.calendar}
                      from={data.from}
                      to={data.to}
                      height={range === "all" || range === "12" ? 220 : 180}
                    />
                    <WorkoutFrequency {...data.frequency} count={data.volume.count} />
                  </CardContent>
                </Card>
              </div>
            </div>

            <FitnessCard />

            <BestEffortsCard activities={activities} />
          </>
        )}
      </div>
    </>
  );
}
