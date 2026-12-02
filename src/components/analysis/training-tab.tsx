"use client";

import { useMemo } from "react";
import { BarsLineChart } from "@/components/charts/bars-line-chart";
import { DailyChart } from "@/components/charts/daily-chart";
import { useChartPalette } from "@/components/charts/echart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { RunAnalysis } from "@/lib/contract/analysis";
import { formatDay } from "@/lib/dates";
import { formatNumber } from "@/lib/metrics/units";

// CTL points a week above which a ramp reads as rising fast (the usual rule of thumb).
const FAST_RAMP = 8;

const km1 = (v: number) => formatNumber(v, 1, " km");
const percent = (v: number) => formatNumber(v, 0, "%");
const points = (v: number) => formatNumber(v, 1);

function Message({ children }: { children: string }) {
  return <CardContent className="py-12 text-center text-sm text-muted-foreground">{children}</CardContent>;
}

export function TrainingTab({ data }: { data: RunAnalysis }) {
  const palette = useChartPalette();
  const { weeks, km, longestKm, share, low, moderate, high, ramp, vdot } = data.standards;

  const labels = useMemo(() => weeks.map((w) => formatDay(w, "d MMM")), [weeks]);
  const titles = useMemo(() => weeks.map((w) => `Week of ${formatDay(w, "d MMM yyyy")}`), [weeks]);

  const longRun = useMemo(
    () => ({
      labels,
      titles,
      bars: { name: "Km", values: km, color: palette.sport.running },
      lines: [
        { name: "Longest run", values: longestKm, color: palette.training.fitness },
        {
          name: "Share of the week",
          values: share.map((s) => (s === null ? null : s * 100)),
          color: palette.series[1],
          axis: 1 as const,
          dashed: true,
        },
      ],
      format: km1,
      format2: percent,
    }),
    [labels, titles, km, longestKm, share, palette],
  );

  // A week without zone data has all three shares at 0: draw it empty.
  const intensity = useMemo(() => {
    const series = (name: string, values: number[], color: string) => ({
      name,
      values: values.map((v, i) => (low[i] + moderate[i] + high[i] === 0 ? null : v * 100)),
      color,
      type: "bar" as const,
      stack: "intensity",
    });
    return [
      series("Low (Z1–2)", low, palette.intensity.low),
      series("Moderate (Z3)", moderate, palette.intensity.moderate),
      series("High (Z4–5)", high, palette.intensity.high),
    ];
  }, [low, moderate, high, palette]);

  const rampInput = useMemo(
    () => ({
      labels,
      titles,
      bars: {
        name: "Ramp rate",
        values: ramp,
        color: palette.training.fitness,
        colors: ramp.map((r) => (r !== null && r > FAST_RAMP ? palette.status.missed : palette.training.fitness)),
      },
      lines: [{ name: "No change", values: weeks.map(() => 0), color: palette.muted, dashed: true }],
      format: points,
      signed: true,
    }),
    [labels, titles, weeks, ramp, palette],
  );

  const vdotSeries = useMemo(() => [{ name: "VDOT", values: vdot, color: palette.sport.running }], [vdot, palette]);

  const empty = data.count === 0;

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Weekly km and long run</CardTitle>
          <CardDescription>
            The long run is the longest run of the week; the share is its part of the week&apos;s km.
          </CardDescription>
        </CardHeader>
        {empty ? (
          <Message>No runs in this range</Message>
        ) : (
          <CardContent>
            <BarsLineChart input={longRun} height={260} />
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Intensity by week</CardTitle>
          <CardDescription>
            Share of time in heart-rate zones 1–2 (low), 3 (moderate) and 4–5 (high). Weeks without heart-rate zones are
            empty.
          </CardDescription>
        </CardHeader>
        {empty ? (
          <Message>No runs in this range</Message>
        ) : (
          <CardContent>
            <DailyChart dates={weeks} series={intensity} format={percent} min={0} max={100} height={260} staticLegend />
          </CardContent>
        )}
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Ramp rate</CardTitle>
            <CardDescription>
              Change in fitness (CTL, all sports) from one Monday to the next. Above about {FAST_RAMP} points a week,
              load is rising fast.
            </CardDescription>
          </CardHeader>
          {ramp.every((r) => r === null) ? (
            <Message>Not enough data</Message>
          ) : (
            <CardContent>
              <BarsLineChart input={rampInput} />
            </CardContent>
          )}
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>VDOT</CardTitle>
            <CardDescription>
              Estimated from your best efforts in the last 120 days, all running. A manual VDOT in Settings is not used
              here.
            </CardDescription>
          </CardHeader>
          {vdot.every((v) => v === null) ? (
            <Message>Not enough data</Message>
          ) : (
            <CardContent>
              <DailyChart dates={weeks} series={vdotSeries} format={points} />
            </CardContent>
          )}
        </Card>
      </div>
    </div>
  );
}
