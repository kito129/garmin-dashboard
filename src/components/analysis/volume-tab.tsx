"use client";

import { format } from "date-fns";
import { useMemo } from "react";
import { BarsLineChart } from "@/components/charts/bars-line-chart";
import { CountBarChart } from "@/components/charts/count-bar-chart";
import { EChart, useChartPalette } from "@/components/charts/echart";
import { monthCurvesOption } from "@/components/charts/month-curves-option";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { RunAnalysis, RunVolume } from "@/lib/contract/analysis";
import type { CountBar } from "@/lib/metrics/frequency";
import { WEEKDAY_NAMES } from "@/lib/metrics/load";
import { formatNumber } from "@/lib/metrics/units";
import { GoalCard } from "./goal-card";

const date = (value: string, pattern: string) => format(new Date(`${value.slice(0, 10)}T12:00:00`), pattern);

// Month labels as on the Trends frequency chart: the year under the first month and each January, and
// past two years only the Januaries.
function monthLabels(months: string[]) {
  return months.map((month, i) => {
    const january = month.endsWith("-01-01");
    if (months.length > 24) return january ? month.slice(0, 4) : "";
    const name = date(month, "MMM");
    if (i !== 0 && !january) return name;
    return `${name}\n${months.length > 12 ? `'${month.slice(2, 4)}` : month.slice(0, 4)}`;
  });
}

const monthTitles = (months: string[]) => months.map((month) => date(month, "MMMM yyyy"));

const km0 = (v: number) => formatNumber(v, 0, " km");
const km1 = (v: number) => formatNumber(v, 1, " km");

function MonthCurves({ curves }: { curves: RunVolume["curves"] }) {
  const palette = useChartPalette();
  const option = useMemo(() => monthCurvesOption({ ...curves, palette }), [curves, palette]);
  return <EChart option={option} height={240} />;
}

export function VolumeTab({ data }: { data: RunAnalysis }) {
  const palette = useChartPalette();
  const { volume } = data;
  const { months, runs } = volume;

  const monthKm = useMemo(
    () => ({
      labels: monthLabels(months.months),
      titles: monthTitles(months.months),
      bars: { name: "Km", values: months.km, color: palette.sport.running, muted: months.partial },
      lines: [{ name: "3-month mean", values: months.kmTrend, color: palette.training.fitness }],
      format: km0,
      palette,
    }),
    [months, palette],
  );
  const monthCount = useMemo(
    () => ({
      labels: monthLabels(months.months),
      titles: monthTitles(months.months),
      bars: { name: "Runs", values: months.count, color: palette.series[0], muted: months.partial },
      lines: [{ name: "3-month mean", values: months.countTrend, color: palette.training.fitness }],
      format: (v: number) => formatNumber(v, 0),
      palette,
    }),
    [months, palette],
  );
  const perRun = useMemo(
    () => ({
      labels: runs.dates.map((d) => date(d, "d MMM yy")),
      titles: runs.dates.map((d) => date(d, "EEE d MMMM yyyy")),
      bars: { name: "Km", values: runs.km, color: palette.sport.running },
      lines: [
        { name: "10-run mean", values: runs.kmTrend, color: palette.training.fitness },
        { name: "Cumulative", values: runs.cumulativeKm, color: palette.series[1], axis: 1 as const },
      ],
      format: km1,
      format2: km0,
      palette,
    }),
    [runs, palette],
  );
  const weekdays: CountBar[] = useMemo(
    () => volume.weekdays.map((value, i) => ({ label: WEEKDAY_NAMES[i].slice(0, 3), title: WEEKDAY_NAMES[i], value })),
    [volume.weekdays],
  );

  const empty = data.count === 0;
  const noRuns = (
    <CardContent className="py-12 text-center text-sm text-muted-foreground">No runs in this range</CardContent>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Km per month</CardTitle>
            <CardDescription>With the mean of the last three months; a partial month is drawn pale.</CardDescription>
          </CardHeader>
          {empty ? (
            noRuns
          ) : (
            <CardContent>
              <BarsLineChart input={monthKm} />
            </CardContent>
          )}
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Runs per month</CardTitle>
            <CardDescription>With the mean of the last three months.</CardDescription>
          </CardHeader>
          {empty ? (
            noRuns
          ) : (
            <CardContent>
              <BarsLineChart input={monthCount} />
            </CardContent>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Month by month</CardTitle>
          <CardDescription>
            Km cumulated by day of the month over the last 12 months, whatever the range; the current month is
            highlighted and the dashed line is the mean.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <MonthCurves curves={volume.curves} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Km per run</CardTitle>
          <CardDescription>With the mean of the last ten runs and the running total on the right.</CardDescription>
        </CardHeader>
        {empty ? (
          noRuns
        ) : (
          <CardContent>
            <BarsLineChart input={perRun} height={260} />
          </CardContent>
        )}
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Runs by weekday</CardTitle>
          </CardHeader>
          {empty ? (
            noRuns
          ) : (
            <CardContent>
              <CountBarChart bars={weekdays} />
            </CardContent>
          )}
        </Card>
        <GoalCard goal={volume.goal} />
      </div>
    </div>
  );
}
