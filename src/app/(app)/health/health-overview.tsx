"use client";

import { DailyChart } from "@/components/charts/daily-chart";
import { useChartPalette } from "@/components/charts/echart";
import type { HealthDay } from "@/lib/contract/health";
import { average, ChartCard, hm, int, type Key, latest, Tile, titleCase, values } from "./health-helpers";

export function Overview({ days }: { days: HealthDay[] }) {
  const palette = useChartPalette();
  const dates = days.map((d) => d.date);
  const last7 = days.slice(-7);
  const avg7 = (key: Key) => average(values(last7, key));
  const show = (v: number | null, f: (v: number) => string = int) => (v === null ? "–" : f(v));

  const rhr = latest(days, "restingHr");
  const hrv = latest(days, "hrvLastNight");
  const sleep = latest(days, "sleepSeconds");
  const sleepDay = sleep ? days.find((d) => d.date === sleep.date) : null;
  const bb = latest(days, "bodyBatteryMax");
  const stress = latest(days, "stressAvg");
  const steps = latest(days, "steps");
  const hrvDay = hrv ? days.find((d) => d.date === hrv.date) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <Tile
          label="Resting heart rate"
          value={rhr ? `${rhr.value} bpm` : "–"}
          sub={`7-day avg ${show(avg7("restingHr"))}`}
        />
        <Tile
          label="HRV last night"
          value={hrv ? `${hrv.value} ms` : "–"}
          sub={
            hrvDay?.hrvStatus ? `${titleCase(hrvDay.hrvStatus)} · 7-day avg ${show(avg7("hrvLastNight"))}` : undefined
          }
        />
        <Tile
          label="Sleep last night"
          value={sleep ? hm(sleep.value / 3600) : "–"}
          sub={sleepDay?.sleepScore ? `Score ${sleepDay.sleepScore} · ${titleCase(sleepDay.sleepQuality)}` : undefined}
        />
        <Tile
          label="Body Battery high"
          value={bb ? String(bb.value) : "–"}
          sub={`7-day avg ${show(avg7("bodyBatteryMax"))}`}
        />
        <Tile
          label="Avg stress"
          value={stress ? String(stress.value) : "–"}
          sub={`7-day avg ${show(avg7("stressAvg"))}`}
        />
        <Tile
          label="Steps"
          value={steps ? steps.value.toLocaleString("en-GB") : "–"}
          sub={`7-day avg ${show(avg7("steps"), (v) => Math.round(v).toLocaleString("en-GB"))}`}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Resting heart rate">
          <DailyChart
            dates={dates}
            series={[{ name: "Resting HR", values: values(days, "restingHr"), color: palette.metric.hr }]}
            format={(v) => `${int(v)}`}
          />
        </ChartCard>
        <ChartCard title="HRV (nightly average, ms)">
          <DailyChart
            dates={dates}
            series={[{ name: "Last night", values: values(days, "hrvLastNight"), color: palette.health.hrv }]}
            band={{
              name: "Balanced range",
              low: values(days, "hrvBalancedLow"),
              high: values(days, "hrvBalancedUpper"),
              color: palette.health.hrv,
            }}
            format={int}
          />
        </ChartCard>
        <ChartCard title="Sleep score">
          <DailyChart
            dates={dates}
            series={[{ name: "Score", values: values(days, "sleepScore"), color: palette.sleep.deep }]}
            format={int}
            min={0}
            max={100}
          />
        </ChartCard>
        <ChartCard title="Average stress">
          <DailyChart
            dates={dates}
            series={[{ name: "Stress", values: values(days, "stressAvg"), color: palette.health.stressAvg }]}
            format={int}
            min={0}
          />
        </ChartCard>
      </div>
    </div>
  );
}
