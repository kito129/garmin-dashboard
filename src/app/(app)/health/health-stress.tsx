"use client";

import { DailyChart } from "@/components/charts/daily-chart";
import { useChartPalette } from "@/components/charts/echart";
import type { HealthDay } from "@/lib/contract/health";
import { ChartCard, int, type Key, values } from "./health-helpers";

export function StressBattery({ days }: { days: HealthDay[] }) {
  const palette = useChartPalette();
  const dates = days.map((d) => d.date);
  const h = (key: Key) => days.map((d) => (d[key] === null ? null : d[key]! / 60));
  const { rest, low, medium, high } = palette.stress;

  return (
    <div className="flex flex-col gap-4">
      <ChartCard title="Stress by level" description="Hours per day at each stress level">
        <DailyChart
          dates={dates}
          height={280}
          min={0}
          format={(v) => `${v.toFixed(1)}h`}
          series={[
            { name: "Rest", values: h("stressRestMin"), color: rest, type: "bar", stack: "stress" },
            { name: "Low", values: h("stressLowMin"), color: low, type: "bar", stack: "stress" },
            { name: "Medium", values: h("stressMediumMin"), color: medium, type: "bar", stack: "stress" },
            { name: "High", values: h("stressHighMin"), color: high, type: "bar", stack: "stress" },
          ]}
        />
      </ChartCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Body Battery" description="Daily range from lowest to highest">
          <DailyChart
            dates={dates}
            min={0}
            max={100}
            format={int}
            series={[{ name: "Highest", values: values(days, "bodyBatteryMax"), color: palette.health.battery }]}
            band={{
              name: "Daily range",
              low: values(days, "bodyBatteryMin"),
              high: values(days, "bodyBatteryMax"),
              color: palette.health.battery,
            }}
          />
        </ChartCard>
        <ChartCard title="Body Battery charged">
          <DailyChart
            dates={dates}
            min={0}
            format={int}
            series={[
              {
                name: "Charged",
                values: values(days, "bodyBatteryCharged"),
                color: palette.health.battery,
                type: "bar",
              },
            ]}
          />
        </ChartCard>
      </div>
    </div>
  );
}
