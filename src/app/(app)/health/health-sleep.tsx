"use client";

import { DailyChart } from "@/components/charts/daily-chart";
import { useChartPalette } from "@/components/charts/echart";
import type { HealthDay } from "@/lib/contract/health";
import { average, ChartCard, hm, hours, int, type Key, Tile, values } from "./health-helpers";

export function Sleep({ days }: { days: HealthDay[] }) {
  const palette = useChartPalette();
  const dates = days.map((d) => d.date);
  const stage = (key: "deepSeconds" | "lightSeconds" | "remSeconds" | "awakeSeconds") => days.map((d) => hours(d[key]));
  const nights = days.filter((d) => d.sleepSeconds);
  const avg = (key: Key) => average(values(nights, key));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile
          label="Avg sleep"
          value={avg("sleepSeconds") ? hm(avg("sleepSeconds")! / 3600) : "–"}
          sub={`${nights.length} nights`}
        />
        <Tile label="Avg score" value={avg("sleepScore") ? int(avg("sleepScore")!) : "–"} />
        <Tile label="Avg deep" value={avg("deepSeconds") ? hm(avg("deepSeconds")! / 3600) : "–"} />
        <Tile label="Avg REM" value={avg("remSeconds") ? hm(avg("remSeconds")! / 3600) : "–"} />
      </div>
      <ChartCard title="Sleep stages" description="Hours per night">
        <DailyChart
          dates={dates}
          height={280}
          min={0}
          format={(v) => `${v.toFixed(1)}h`}
          series={[
            { name: "Deep", values: stage("deepSeconds"), color: palette.sleep.deep, type: "bar", stack: "sleep" },
            { name: "Light", values: stage("lightSeconds"), color: palette.sleep.light, type: "bar", stack: "sleep" },
            { name: "REM", values: stage("remSeconds"), color: palette.sleep.rem, type: "bar", stack: "sleep" },
            { name: "Awake", values: stage("awakeSeconds"), color: palette.sleep.awake, type: "bar", stack: "sleep" },
          ]}
        />
      </ChartCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Sleep vs need" description="Hours slept and Garmin's sleep need for that night">
          <DailyChart
            dates={dates}
            min={0}
            format={(v) => `${v.toFixed(1)}h`}
            series={[
              { name: "Slept", values: days.map((d) => hours(d.sleepSeconds)), color: palette.sleep.deep },
              {
                name: "Need",
                values: days.map((d) => (d.sleepNeedMin === null ? null : d.sleepNeedMin / 60)),
                color: palette.muted,
              },
            ]}
          />
        </ChartCard>
        <ChartCard title="Heart rate during sleep">
          <DailyChart
            dates={dates}
            series={[{ name: "Avg HR asleep", values: values(days, "sleepAvgHr"), color: palette.metric.hr }]}
            format={int}
          />
        </ChartCard>
      </div>
    </div>
  );
}
