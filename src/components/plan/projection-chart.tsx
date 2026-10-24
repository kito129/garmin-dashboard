"use client";

import { useQuery } from "@tanstack/react-query";
import { axisStyle, baseOption, EChart, useChartPalette } from "@/components/charts/echart";
import { Skeleton } from "@/components/ui/skeleton";
import { PLAN_PROJECTION_KEY } from "@/hooks/use-planning";
import { getJson } from "@/lib/api";
import { daysBetween, todayLocal } from "@/lib/dates";
import { formatDate } from "@/lib/metrics/units";
import type { PlanProjection } from "@/lib/queries/planning";

const SERIES = [
  { key: "ctl", name: "Fitness (CTL)" },
  { key: "atl", name: "Fatigue (ATL)" },
  { key: "tsb", name: "Form (TSB)" },
] as const;

function RaceDayNote({ projection }: { projection: PlanProjection }) {
  const race = projection.raceDay!;
  const gapDays = projection.lastPlanned ? daysBetween(projection.lastPlanned, race.date) : null;
  if (gapDays === null || gapDays > 10) {
    return (
      <p className="text-muted-foreground text-sm">
        Nothing is planned in the {gapDays === null ? "time" : `${gapDays} days`} before {formatDate(race.date)}, so the race-day numbers would only
        show rest. Plan the final weeks to see where you would arrive.
      </p>
    );
  }
  const verdict = race.tsb >= 0 ? "fresh for the race" : race.tsb < -10 ? "still tired: the taper may be too short" : "slightly tired";
  return (
    <p className="text-muted-foreground text-sm">
      On {formatDate(race.date)} the plan would leave you at fitness <b className="text-foreground">{Math.round(race.ctl)}</b>, fatigue{" "}
      <b className="text-foreground">{Math.round(race.atl)}</b> and form <b className="text-foreground">{Math.round(race.tsb)}</b>: {verdict}. Planned
      load is estimated from your own sessions.
    </p>
  );
}

// Fitness, fatigue and form so far (solid) and as the plan would take them (dashed).
export function ProjectionChart({ planId, raceName }: { planId: number; raceName?: string }) {
  const palette = useChartPalette();
  const today = todayLocal();
  const { data, isLoading } = useQuery({
    queryKey: [...PLAN_PROJECTION_KEY, planId, today],
    queryFn: () => getJson<PlanProjection>(`/api/plans/${planId}/projection?today=${today}`),
  });
  if (isLoading || !data) return <Skeleton className="h-72 w-full" />;
  if (!data.days.length) return <p className="text-muted-foreground text-sm">No training load yet.</p>;

  const dates = data.days.map((d) => d.date);
  const lastReal = data.days.findLastIndex((d) => !d.projected);
  const series = SERIES.flatMap((s, i) => {
    const color = palette.series[i];
    const values = data.days.map((d) => Math.round(d[s.key]));
    return [
      { name: s.name, type: "line", showSymbol: false, lineStyle: { color, width: 2 }, itemStyle: { color }, data: values.map((v, j) => (j <= lastReal ? v : null)) },
      // The projection starts at the last real day so the two lines join.
      { name: s.name, type: "line", showSymbol: false, lineStyle: { color, width: 2, type: "dashed" }, itemStyle: { color }, data: values.map((v, j) => (j >= lastReal ? v : null)) },
    ];
  });
  const marks = [
    { xAxis: today, label: { formatter: "today", color: palette.muted }, lineStyle: { color: palette.axis } },
    ...(data.raceDay ? [{ xAxis: data.raceDay.date, label: { formatter: raceName ?? "race", color: palette.text }, lineStyle: { color: palette.text } }] : []),
  ];
  (series[0] as Record<string, unknown>).markLine = { symbol: "none", silent: true, data: marks };

  return (
    <div className="flex flex-col gap-2">
      <EChart
        height={280}
        option={{
          ...baseOption(palette),
          grid: { left: 40, right: 16, top: 32, bottom: 28 },
          legend: { top: 0, data: SERIES.map((s) => s.name), textStyle: { color: palette.textSecondary } },
          tooltip: { ...(baseOption(palette).tooltip as object), trigger: "axis" },
          xAxis: { type: "category", data: dates, ...axisStyle(palette), axisLabel: { ...axisStyle(palette).axisLabel, formatter: (d: string) => d.slice(5) } },
          yAxis: { type: "value", ...axisStyle(palette) },
          series,
        }}
      />
      {data.raceDay && <RaceDayNote projection={data} />}
      {!data.lastPlanned && <p className="text-muted-foreground text-sm">No sessions are planned after today, so the dashed lines show rest.</p>}
    </div>
  );
}
