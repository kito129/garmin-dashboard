"use client";

import { DailyChart } from "@/components/charts/daily-chart";
import { useChartPalette } from "@/components/charts/echart";
import type { HealthDay } from "@/lib/contract/health";
import { ChartCard, int, latest, values } from "./health-helpers";

export function ActivityBody({ days }: { days: HealthDay[] }) {
  const palette = useChartPalette();
  const dates = days.map((d) => d.date);
  const stepsGoal = latest(days, "stepsGoal")?.value;
  const intensityGoal = latest(days, "intensityGoal")?.value;
  const weights = days.filter((d) => d.weightKg !== null);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard title="Steps">
          <DailyChart
            dates={dates}
            min={0}
            format={(v) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10_000 ? 0 : 1)}k` : int(v))}
            series={[{ name: "Steps", values: values(days, "steps"), color: palette.health.steps, type: "bar" }]}
            goal={stepsGoal ? { value: stepsGoal, label: `Goal ${stepsGoal.toLocaleString("en-GB")}` } : undefined}
          />
        </ChartCard>
        <ChartCard
          title="Intensity minutes"
          description={intensityGoal ? `Weekly goal ${intensityGoal} min` : undefined}
        >
          <DailyChart
            dates={dates}
            min={0}
            format={int}
            series={[
              {
                name: "Moderate",
                values: values(days, "intensityModerate"),
                color: palette.intensity.moderate,
                type: "bar",
                stack: "im",
              },
              {
                name: "Vigorous",
                values: values(days, "intensityVigorous"),
                color: palette.intensity.high,
                type: "bar",
                stack: "im",
              },
            ]}
          />
        </ChartCard>
        <ChartCard title="Respiration (breaths/min)">
          <DailyChart
            dates={dates}
            format={int}
            series={[
              { name: "Avg respiration", values: values(days, "respirationAvg"), color: palette.health.respiration },
            ]}
          />
        </ChartCard>
        <ChartCard title="Blood oxygen (SpO₂ %)">
          <DailyChart
            dates={dates}
            format={int}
            series={[{ name: "Avg SpO₂", values: values(days, "spo2Avg"), color: palette.health.spo2 }]}
          />
        </ChartCard>
      </div>
      <ChartCard
        title="Weight"
        description={weights.length ? `${weights.length} weigh-ins in this range` : "No weigh-ins in this range"}
      >
        {weights.length > 0 && (
          <DailyChart
            dates={weights.map((d) => d.date)}
            format={(v) => `${v.toFixed(1)} kg`}
            series={[{ name: "Weight", values: values(weights, "weightKg"), color: palette.health.weight }]}
          />
        )}
      </ChartCard>
    </div>
  );
}
