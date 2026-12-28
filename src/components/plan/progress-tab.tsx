"use client";

import { useQuery } from "@tanstack/react-query";
import { SearchX } from "lucide-react";
import { useChartPalette } from "@/components/charts/echart";
import { formatField } from "@/components/analysis/format-field";
import { ScatterCard } from "@/components/analysis/scatter-card";
import { TrainingTab } from "@/components/analysis/training-tab";
import { EmptyState } from "@/components/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { analysisQuery } from "@/hooks/use-analysis";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { planProgressQuery } from "@/hooks/use-plans";
import { errorToast } from "@/lib/api";
import { type ProgressKpi, type ProgressKpiKey, type RangeParams, SHORT_RUN_M } from "@/lib/contract/analysis";
import { windowLabel } from "@/lib/format-window";

// Heart rate, pace and efficiency are read from the easy runs only.
const EASY_KPIS: ProgressKpiKey[] = ["ef", "pace", "avgHr"];

const KPI_META: Record<ProgressKpiKey, { label: string; format: (v: number) => string }> = {
  kmPerWeek: { label: "Km per week", format: (v) => `${v.toFixed(1)} km/wk` },
  longRunKm: { label: "Longest run", format: (v) => `${v.toFixed(1)} km` },
  ef: { label: "EF (easy runs)", format: (v) => v.toFixed(2) },
  pace: { label: "Pace (easy runs)", format: (v) => formatField("paceS", v) },
  avgHr: { label: "Avg HR (easy runs)", format: (v) => formatField("avgHr", v) },
  vdot: { label: "VDOT", format: (v) => v.toFixed(1) },
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// Below this many runs in a window, a change is too small a sample to call good or bad.
const FEW_RUNS = 3;

// `startRuns` and `nowRuns` count the runs the value is built from: the easy runs for ef, pace and heart rate.
function KpiTile({ kpi, startRuns, nowRuns }: { kpi: ProgressKpi; startRuns: number; nowRuns: number }) {
  const palette = useChartPalette();
  const { label, format } = KPI_META[kpi.key];
  const { start, now, better } = kpi;
  const hasBoth = start !== null && now !== null;
  // The delta is the same unit as the value, so it reads the same; a change that rounds to nothing is no change.
  const delta = hasBoth ? now - start : 0;
  const text = format(Math.abs(delta));
  const flat = !hasBoth || text === format(0);
  const good = better === "up" ? delta > 0 : delta < 0;
  const few = Math.min(startRuns, nowRuns) < FEW_RUNS;
  const color = flat || few ? palette.textSecondary : good ? palette.status.success : palette.status.missed;
  return (
    <div className="flex flex-col gap-1 rounded-lg border p-3">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-xl font-semibold tabular-nums">{now === null ? "–" : format(now)}</span>
      <span className="text-xs text-muted-foreground tabular-nums">
        from {start === null ? "–" : format(start)} · {plural(startRuns, "run")}
      </span>
      {hasBoth && (
        <span className="w-fit text-xs font-medium tabular-nums" style={{ color }}>
          {flat ? "No change" : `${delta < 0 ? "−" : "+"}${text}`}
        </span>
      )}
      {hasBoth && few && <span className="text-xs text-muted-foreground">few runs</span>}
    </div>
  );
}

// The analysis charts over the plan's dates. Efficiency, pace and heart rate use the easy runs, like their tiles.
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
      <ScatterCard x="day" ys={["ef"]} params={params} easyOnly title="Efficiency factor over time (easy runs)" />
      <ScatterCard
        x="day"
        ys={["paceS", "avgHr"]}
        params={params}
        easyOnly
        title="Pace and heart rate over time (easy runs)"
      />
      <ScatterCard x="day" ys={["distanceM"]} params={params} title="Run distance over time" />
    </>
  );
}

// The window before the plan against its latest days, then the analysis charts over the plan's dates.
export function ProgressTab({ planId, onShowGoals }: { planId: number; onShowGoals: () => void }) {
  // The Analysis page's switch for the short runs.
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
  const { startWindow, nowWindow } = data;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 text-sm text-muted-foreground">
        <p>
          The {windowLabel(data.windowDays)} before the plan against{" "}
          {nowWindow.days > 0 ? `its latest ${plural(nowWindow.days, "day")}` : "its first days"}. Runs under{" "}
          {SHORT_RUN_M / 1000} km are {excludeShort ? "hidden" : "included"}, as on the Analysis page.
        </p>
        <p>
          Predicted race time:{" "}
          <button type="button" className="underline underline-offset-2" onClick={onShowGoals}>
            see Goals
          </button>
          .
        </p>
      </div>
      <p className="text-sm text-muted-foreground tabular-nums">
        Before the plan: {plural(startWindow.runs, "run")} in {plural(startWindow.days, "day")}
        {nowWindow.days > 0 && (
          <>
            {" "}
            · Plan, last {plural(nowWindow.days, "day")}: {plural(nowWindow.runs, "run")}
          </>
        )}
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {data.kpis.map((kpi) => {
          const easy = EASY_KPIS.includes(kpi.key);
          return (
            <KpiTile
              key={kpi.key}
              kpi={kpi}
              startRuns={easy ? startWindow.easyRuns : startWindow.runs}
              nowRuns={easy ? nowWindow.easyRuns : nowWindow.runs}
            />
          );
        })}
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
