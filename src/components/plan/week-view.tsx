"use client";

import { useMutation } from "@tanstack/react-query";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight, Lock, Plus, RefreshCw, Sparkles } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { SportIcon } from "@/components/sport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAiStatus } from "@/hooks/use-data";
import { usePlanWeek, useRefreshPlanning } from "@/hooks/use-planning";
import { ApiError, fetchJson } from "@/lib/api";
import { addDays, todayLocal } from "@/lib/dates";
import { periodStart } from "@/lib/metrics/load";
import { activityLabel, type Sport } from "@/lib/metrics/sport";
import { formatMinutes } from "@/lib/metrics/units";
import type { WeekActivity, WeekWorkout } from "@/lib/queries/planning";
import type { WorkoutState } from "@/lib/training/compliance";
import { INTENSITIES } from "@/lib/training/estimate";
import { MODEL_LABEL } from "@/lib/training/plan-params";
import { PHASE_LABEL, type PlanSkeleton, type SkeletonWeek } from "@/lib/training/skeleton";
import { describeSteps } from "@/lib/training/workout";
import { cn } from "@/lib/utils";
import { ExportDialog } from "./export-dialog";
import { WeekReview } from "./week-review";
import { WorkoutDialogTrigger } from "./workout-dialog";

const STATE_LABEL: Partial<Record<WorkoutState, string>> = {
  done: "Done",
  partial: "Partly done",
  longer: "Done, longer",
  missed: "Missed",
  skipped: "Skipped",
  today: "Today",
};
const STATE_VARIANT: Partial<Record<WorkoutState, "default" | "secondary" | "destructive" | "outline">> = {
  done: "default",
  longer: "default",
  partial: "secondary",
  missed: "destructive",
  skipped: "outline",
  today: "outline",
};
// The intensity colors of the chart palette (lib/chart-theme.ts), as Tailwind utilities.
const INTENSITY_DOT = {
  low: "bg-intensity-low",
  moderate: "bg-intensity-moderate",
  high: "bg-intensity-high",
} as const;

const dayLabel = (date: string) => format(new Date(`${date}T12:00:00`), "EEE d");
const rangeLabel = (start: string, end: string) =>
  `${format(new Date(`${start}T12:00:00`), "d MMM")} – ${format(new Date(`${end}T12:00:00`), "d MMM yyyy")}`;

function WorkoutTile({ w, onOpen }: { w: WeekWorkout; onOpen: () => void }) {
  const steps = w.steps?.length ? describeSteps(w.steps) : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      title={w.rationale?.purpose}
      className={cn(
        "flex w-full flex-col gap-1 rounded-md border bg-card p-2 text-left text-xs transition-colors hover:bg-muted/50",
        w.state === "skipped" && "opacity-60",
      )}
    >
      <span className="flex items-center gap-1.5">
        <SportIcon sport={w.sport} />
        <span className={cn("min-w-0 flex-1 truncate text-sm font-medium", w.state === "skipped" && "line-through")}>
          {w.title}
        </span>
        {w.fixed && <Lock className="size-3 shrink-0 text-muted-foreground" aria-label="Fixed" />}
      </span>
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <span
          className={cn("size-2 shrink-0 rounded-full", INTENSITY_DOT[w.intensity])}
          aria-label={`${w.intensity} intensity`}
        />
        {w.durationS ? formatMinutes(w.durationS) : "–"}
        {w.distanceM ? ` · ${(w.distanceM / 1000).toFixed(1)} km` : ""}
      </span>
      {steps && <span className="line-clamp-2 text-muted-foreground">{steps}</span>}
      {STATE_LABEL[w.state] && (
        <span className="flex flex-wrap items-center gap-1">
          <Badge variant={STATE_VARIANT[w.state]}>
            {w.substitute && w.state !== "skipped" ? "Stood in" : STATE_LABEL[w.state]}
          </Badge>
          {w.execution && (
            <span
              className="font-medium text-foreground tabular-nums"
              title="How well it was done: volume, intensity and specificity"
            >
              {w.execution.score}%
            </span>
          )}
          {w.match && w.match.shiftDays !== 0 && (
            <span className="text-muted-foreground">
              on{" "}
              {format(
                new Date(`${w.match.activity.date}T12:00:00`),
                Math.abs(w.match.shiftDays) > 6 ? "EEE d MMM" : "EEE",
              )}
            </span>
          )}
          {w.match && <span className="truncate text-muted-foreground">{formatMinutes(w.match.activity.seconds)}</span>}
        </span>
      )}
      {w.substitute && w.match && (
        <span className="flex items-center gap-1 truncate text-muted-foreground">
          <SportIcon sport={w.match.activity.sport} className="size-3" />
          {activityLabel(w.match.activity)}
        </span>
      )}
      {w.execution?.notes[0] && <span className="line-clamp-2 text-muted-foreground">{w.execution.notes[0]}</span>}
    </button>
  );
}

function UnplannedTile({ a }: { a: WeekActivity }) {
  return (
    <Link
      href={`/activities/${a.id}`}
      className="flex flex-col gap-1 rounded-md border border-dashed p-2 text-xs hover:bg-muted/50"
    >
      <span className="flex items-center gap-1.5">
        <SportIcon sport={a.sport} />
        <span className="min-w-0 flex-1 truncate font-medium">{activityLabel(a)}</span>
      </span>
      <span className="text-muted-foreground">
        {a.countsToward ? `Counts for the week of ${format(new Date(`${a.countsToward}T12:00:00`), "d MMM")}` : "Extra"}{" "}
        · {formatMinutes(a.seconds)}
        {a.trainingLoad && !a.countsToward ? ` · +${Math.round(a.trainingLoad)} load to the plan` : ""}
      </span>
    </Link>
  );
}

function SkeletonInfo({ planId, week }: { planId: number; week: SkeletonWeek }) {
  const refresh = useRefreshPlanning();
  const { data: ai } = useAiStatus();
  const rebuild = useMutation({
    mutationFn: (mode: "template" | "ai") =>
      fetchJson(`/api/plans/${planId}/generate`, {
        method: "POST",
        body: JSON.stringify({ mode, weeks: [week.weekStart] }),
      }),
    onSuccess: (_, mode) => {
      refresh();
      toast.success(mode === "ai" ? "The coach is rewriting this week" : "Week rebuilt");
    },
    onError: (e) => toast.error(e.message, { description: e instanceof ApiError ? e.hint : undefined }),
  });
  const t = week.targets;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge variant="secondary">
          Week {week.index} · {PHASE_LABEL[week.phase]}
          {week.recovery ? " · recovery" : week.cutback ? " · easier" : ""}
          {week.goal ? ` · toward ${week.goal.name}` : ""}
          {week.model ? ` · ${MODEL_LABEL[week.model]}` : ""}
          {week.raceWeek ? " · race" : ""}
        </Badge>
        <span className="text-muted-foreground">
          aims for {formatMinutes(t.totalMin * 60)}
          {t.longMin
            ? `, long ${formatMinutes(t.longMin * 60)}${t.longClimbM ? ` with ~${t.longClimbM} m up` : ""}`
            : ""}
          , {t.quality} quality
        </span>
        <span className="text-xs text-muted-foreground">
          {week.gen === "ai" ? "· by the AI coach" : week.gen === "template" ? "· from templates" : ""}
        </span>
        <span className="ml-auto flex gap-1">
          <Button
            size="sm"
            variant="ghost"
            disabled={rebuild.isPending || !ai?.features.feedback || Boolean(ai?.busy)}
            title={ai?.busy ? `The coach is busy: ${ai.busy.label}` : undefined}
            onClick={() =>
              window.confirm("Let the AI coach rewrite this week? Workouts you wrote, edited or fixed stay.") &&
              rebuild.mutate("ai")
            }
          >
            <Sparkles />
            Rewrite with AI
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={rebuild.isPending}
            onClick={() =>
              window.confirm("Rebuild this week from templates? Workouts you wrote, edited or fixed stay.") &&
              rebuild.mutate("template")
            }
          >
            <RefreshCw className={rebuild.isPending ? "animate-spin" : undefined} />
            Rebuild from template
          </Button>
        </span>
      </div>
      {week.note && <p className="text-sm text-muted-foreground">{week.note}</p>}
      {week.violations?.map((v) => (
        <p key={v} className="text-xs text-destructive">
          {v}
        </p>
      ))}
    </div>
  );
}

export function WeekView({
  planId,
  weekStart,
  onWeekChange,
  skeleton,
}: {
  planId: number;
  weekStart: string;
  onWeekChange: (week: string) => void;
  skeleton?: PlanSkeleton | null;
}) {
  const { data: week, isLoading } = usePlanWeek(planId, weekStart);
  const skeletonWeek = skeleton?.weeks.find((w) => w.weekStart === weekStart) ?? null;
  const today = todayLocal();
  const candidates = week
    ? week.days.flatMap((d) => [...d.unplanned, ...d.workouts.flatMap((w) => (w.match ? [w.match.activity] : []))])
    : [];
  const s = week?.summary;
  const d = week?.due;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="icon"
          variant="outline"
          className="size-8"
          aria-label="Previous week"
          onClick={() => onWeekChange(addDays(weekStart, -7))}
        >
          <ChevronLeft />
        </Button>
        <Button size="sm" variant="outline" onClick={() => onWeekChange(periodStart(today, "week"))}>
          This week
        </Button>
        <Button
          size="icon"
          variant="outline"
          className="size-8"
          aria-label="Next week"
          onClick={() => onWeekChange(addDays(weekStart, 7))}
        >
          <ChevronRight />
        </Button>
        <span className="text-sm font-medium">{rangeLabel(weekStart, addDays(weekStart, 6))}</span>
        <ExportDialog planId={planId} weekStart={weekStart} weekLabel={rangeLabel(weekStart, addDays(weekStart, 6))} />
        {s && d && (
          <span className="ml-auto flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span>
              Planned <b className="text-foreground">{formatMinutes(s.plannedS)}</b>
            </span>
            {d.adherence !== null && (
              <span title="Sessions turned up for (done, stood in for or partly done) of those due">
                Adherence <b className="text-foreground">{Math.round(d.adherence * 100)}%</b>
              </span>
            )}
            {d.execution !== null && (
              <span title="How well the done sessions went: volume, intensity and specificity, weighted by load">
                Execution <b className="text-foreground">{d.execution}%</b>
              </span>
            )}
            {s.keySessions.total > 0 && (
              <span>
                Key sessions{" "}
                <b className="text-foreground">
                  {s.keySessions.done}/{s.keySessions.total}
                </b>
              </span>
            )}
            <span title="Training load of everything done this week, planned or not">
              Load <b className="text-foreground">{s.actualLoad}</b> / {s.plannedLoad} planned
              {s.extraLoad > 0 ? ` (+${s.extraLoad} extra)` : ""}
            </span>
          </span>
        )}
      </div>

      {skeletonWeek && <SkeletonInfo planId={planId} week={skeletonWeek} />}

      {s && Object.keys(s.bySport).length > 0 && (
        <div className="flex flex-wrap gap-2 text-xs">
          {Object.entries(s.bySport).map(([sport, v]) => (
            <span key={sport} className="inline-flex items-center gap-1.5 rounded-full border bg-muted/50 px-2 py-0.5">
              <SportIcon sport={sport as Sport} className="size-3" />
              {formatMinutes(v.actualS)} / {formatMinutes(v.plannedS)}
            </span>
          ))}
        </div>
      )}

      {isLoading || !week ? (
        <Skeleton className="h-72 w-full" />
      ) : (
        <div className="grid gap-2 md:grid-cols-7">
          {week.days.map((day) => (
            <div
              key={day.date}
              className={cn(
                "flex min-h-32 flex-col gap-2 rounded-lg border bg-muted/20 p-2",
                day.date === today && "border-brand",
              )}
            >
              <div className="flex items-center justify-between">
                <span
                  className={cn(
                    "text-xs font-medium",
                    day.date === today ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {dayLabel(day.date)}
                </span>
                <WorkoutDialogTrigger planId={planId} date={day.date} candidates={candidates}>
                  {(open) => (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-6"
                      aria-label={`Add a workout on ${dayLabel(day.date)}`}
                      onClick={open}
                    >
                      <Plus className="size-3.5" />
                    </Button>
                  )}
                </WorkoutDialogTrigger>
              </div>
              {day.workouts.map((w) => (
                <WorkoutDialogTrigger key={w.id} planId={planId} date={day.date} workout={w} candidates={candidates}>
                  {(open) => <WorkoutTile w={w} onOpen={open} />}
                </WorkoutDialogTrigger>
              ))}
              {day.unplanned.map((a) => (
                <UnplannedTile key={a.id} a={a} />
              ))}
              {!day.workouts.length && !day.unplanned.length && (
                <span className="mt-auto text-xs text-muted-foreground">Rest</span>
              )}
            </div>
          ))}
        </div>
      )}
      {weekStart <= periodStart(today, "week") && <WeekReview planId={planId} weekStart={weekStart} />}

      <p className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        Intensity:
        {INTENSITIES.map((i) => (
          <span key={i} className="inline-flex items-center gap-1">
            <span className={cn("size-2 rounded-full", INTENSITY_DOT[i])} aria-hidden />
            {i}
          </span>
        ))}
        <span className="inline-flex items-center gap-1">
          <Lock className="size-3" aria-hidden /> fixed commitment
        </span>
      </p>
    </div>
  );
}
