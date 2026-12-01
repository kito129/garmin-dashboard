"use client";

import { DailyChart } from "@/components/charts/daily-chart";
import { useChartPalette } from "@/components/charts/echart";
import type { HealthDay } from "@/lib/contract/health";
import { ChartCard, int, latest, Tile, titleCase, values } from "./health-helpers";

export function Hrv({ days }: { days: HealthDay[] }) {
  const palette = useChartPalette();
  const dates = days.map((d) => d.date);
  const statuses = days.reduce<Record<string, number>>((acc, d) => {
    if (d.hrvStatus) acc[d.hrvStatus] = (acc[d.hrvStatus] ?? 0) + 1;
    return acc;
  }, {});
  const last = latest(days, "hrvLastNight");
  const lastDay = last ? days.find((d) => d.date === last.date) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Last night" value={last ? `${last.value} ms` : "–"} sub={titleCase(lastDay?.hrvStatus ?? null)} />
        <Tile label="7-day average" value={lastDay?.hrvWeekly ? `${lastDay.hrvWeekly} ms` : "–"} />
        <Tile
          label="Balanced range"
          value={lastDay?.hrvBalancedLow ? `${lastDay.hrvBalancedLow}–${lastDay.hrvBalancedUpper} ms` : "–"}
        />
        <Tile
          label="Status in range"
          value={Object.keys(statuses).length ? `${statuses.BALANCED ?? 0} balanced` : "–"}
          sub={Object.entries(statuses)
            .filter(([s]) => s !== "BALANCED")
            .map(([s, n]) => `${n} ${titleCase(s).toLowerCase()}`)
            .join(" · ")}
        />
      </div>
      <ChartCard title="Nightly HRV" description="Last-night average and 7-day average against your balanced range">
        <DailyChart
          dates={dates}
          height={300}
          format={int}
          series={[
            { name: "Last night", values: values(days, "hrvLastNight"), color: palette.health.hrv },
            { name: "7-day avg", values: values(days, "hrvWeekly"), color: palette.health.hrvAvg },
          ]}
          band={{
            name: "Balanced range",
            low: values(days, "hrvBalancedLow"),
            high: values(days, "hrvBalancedUpper"),
            color: palette.health.hrv,
          }}
        />
      </ChartCard>
    </div>
  );
}
