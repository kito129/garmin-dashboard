"use client";

import { useQuery } from "@tanstack/react-query";
import { SearchX } from "lucide-react";
import { useChartPalette } from "@/components/charts/echart";
import { formatField } from "@/components/analysis/format-field";
import { ScatterCard } from "@/components/analysis/scatter-card";
import { TrainingTab } from "@/components/analysis/training-tab";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { analysisQuery } from "@/hooks/use-analysis";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { planProgressQuery } from "@/hooks/use-plans";
import { errorToast } from "@/lib/api";
import type { ProgressKpi, ProgressKpiKey, RangeParams } from "@/lib/contract/analysis";

const KPI_META: Record<ProgressKpiKey, { label: string; format: (v: number) => string }> = {
  kmPerWeek: { label: "Km per week", format: (v) => `${v.toFixed(1)} km/wk` },
  longRun: { label: "Longest run", format: (v) => `${v.toFixed(1)} km` },
  ef: { label: "EF (easy runs)", format: (v) => v.toFixed(2) },
  pace: { label: "Pace (easy runs)", format: (v) => formatField("paceS", v) },
  avgHr: { label: "Avg HR (easy runs)", format: (v) => formatField("avgHr", v) },
  vdot: { label: "VDOT", format: (v) => v.toFixed(1) },
};

function KpiTile({ kpi }: { kpi: ProgressKpi }) {
  const palette = useChartPalette();
  const { label, format } = KPI_META[kpi.key];
  const { start, now, better } = kpi;
  const hasBoth = start !== null && now !== null;
  // The delta is the same unit as the value, so it reads the same; a change that rounds to nothing is no change.
  const delta = hasBoth ? now - start : 0;
  const text = format(Math.abs(delta));
  const flat = !hasBoth || text === format(0);
  const good = better === "up" ? delta > 0 : delta < 0;
  const color = flat ? palette.textSecondary : good ? palette.status.success : palette.status.missed;
  return (
    <div className="flex flex-col gap-1 rounded-lg border p-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-xl font-semibold tabular-nums">{now === null ? "–" : format(now)}</span>
      <span className="text-xs text-muted-foreground tabular-nums">from {start === null ? "–" : format(start)}</span>
      {hasBoth && (
        <span className="w-fit text-xs font-medium tabular-nums" style={{ color }}>
          {flat ? "No change" : `${delta < 0 ? "−" : "+"}${text}`}
        </span>
      )}
    </div>
  );
}

// The analysis charts over the plan's dates.
function ProgressCharts({ params }: { params: RangeParams }) {
  const { data, error } = useQuery(analysisQuery({ ...params, binKm: 2 }));
  return (
    <>
      {error && !data ? (
        <EmptyState icon={SearchX} title="Could not load the charts">
          {errorToast(error).message}
        </EmptyState>
      ) : data ? (
        <TrainingTab data={data} />
      ) : (
        <Skeleton className="h-96 w-full" />
      )}
      <ScatterCard x="day" ys={["ef"]} params={params} title="Efficiency factor over time" />
      <ScatterCard x="day" ys={["paceS", "avgHr"]} params={params} title="Pace and heart rate over time" />
      <ScatterCard x="day" ys={["distanceM"]} params={params} title="Long runs over time" />
    </>
  );
}

// The 4 weeks before the plan against its latest 4 weeks, then the analysis charts over the plan's dates.
export function ProgressTab({ planId, onShowGoals }: { planId: number; onShowGoals: () => void }) {
  // The Analysis page's switch for runs under 2 km.
  const [storedShort] = useLocalStorage<boolean>("analysis.excludeShort", true);
  const excludeShort = storedShort !== false;
  const { data, error } = useQuery(planProgressQuery(planId, excludeShort));

  if (error && !data) {
    return (
      <EmptyState icon={SearchX} title="Could not load the progress">
        {errorToast(error).message}
      </EmptyState>
    );
  }
  if (!data) return <Skeleton className="h-96 w-full" />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 text-sm text-muted-foreground">
        <p>
          The 4 weeks before the plan against its latest 4 weeks. Runs under 2 km are{" "}
          {excludeShort ? "hidden" : "included"}, as on the Analysis page.
        </p>
        <p>
          Predicted race time:{" "}
          <Button type="button" variant="link" className="h-auto p-0" onClick={onShowGoals}>
            see Goals
          </Button>
          .
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {data.kpis.map((kpi) => (
          <KpiTile key={kpi.key} kpi={kpi} />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Easy runs are the runs Garmin labels Aerobic base or Recovery, so effort does not skew the comparison.
      </p>
      {!data.started ? (
        <p className="py-8 text-center text-sm text-muted-foreground">The plan has not started yet.</p>
      ) : (
        <ProgressCharts params={{ from: data.from, to: data.to, run: "all", excludeShort }} />
      )}
    </div>
  );
}
