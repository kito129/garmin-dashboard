"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { FitnessCard } from "@/components/training/fitness-card";
import {
  BestEffortChart,
  FitnessCharts,
  personalBests,
  rangeStart,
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
import type { Period, VolumeMetric } from "@/lib/metrics/load";
import { formatDate, formatDuration, formatPace } from "@/lib/metrics/units";
import type { ActivityListItem } from "@/lib/queries/activities";

const RANGES = { "3": "Last 3 months", "6": "Last 6 months", "12": "Last 12 months", all: "All time" } as const;
type Range = keyof typeof RANGES;

export function TrendsView() {
  const [range, setRange] = useLocalStorage<Range>("trends.range", "6");
  const [period, setPeriod] = useLocalStorage<Period>("trends.period", "week");
  const [metric, setMetric] = useLocalStorage<VolumeMetric>("trends.metric", "time");
  const { data = [], isLoading } = useQuery({
    queryKey: ["activities"],
    queryFn: () => getJson<ActivityListItem[]>("/api/activities"),
  });

  const from = rangeStart(range === "all" ? null : Number(range), data);
  const inRange = data.filter((a) => a.startLocal >= from);
  const runs = inRange.filter((a) => a.sport === "running");
  const bests = personalBests(runs);

  return (
    <>
      <PageHeader title="Trends" description="Training volume, load and progress over time" />
      <div className="flex flex-col gap-4 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={range} onValueChange={(value) => setRange(value as Range)}>
            <SelectTrigger className="w-40" aria-label="Date range">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(RANGES).map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
                  <CardDescription>Daily training load, darker is more</CardDescription>
                </CardHeader>
                <CardContent>
                  <TrainingCalendar activities={inRange} from={from} height={range === "all" || range === "12" ? 220 : 180} />
                </CardContent>
              </Card>
            </div>

            <FitnessCard />

            {runs.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle>Running best efforts</CardTitle>
                  <CardDescription>Each dot is a run&apos;s fastest stretch over that distance; the line is the best so far.</CardDescription>
                </CardHeader>
                <CardContent className="grid gap-6 lg:grid-cols-2">
                  {bests
                    .filter((b) => b.best)
                    .map((b) => (
                      <div key={b.key}>
                        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                          <span className="font-medium">{b.label}</span>
                          <span className="text-muted-foreground">
                            Best <span className="text-foreground font-semibold">{formatDuration(b.seconds)}</span> (
                            {formatPace(b.meters / b.seconds!)}) ·{" "}
                            <Link href={`/activities/${b.best!.id}`} className="hover:underline">
                              {formatDate(b.best!.startLocal)}
                            </Link>
                          </span>
                        </div>
                        <BestEffortChart activities={runs} effortKey={b.key} from={from} />
                      </div>
                    ))}
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
    </>
  );
}
