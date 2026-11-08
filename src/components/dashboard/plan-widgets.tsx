"use client";

import { format } from "date-fns";
import Link from "next/link";
import { SportIcon } from "@/components/sport";
import { Skeleton } from "@/components/ui/skeleton";
import { usePlanning, usePlanWeek } from "@/hooks/use-planning";
import { addDays, todayLocal } from "@/lib/dates";
import { periodStart } from "@/lib/metrics/load";
import { formatMinutes } from "@/lib/metrics/units";
import type { WeekWorkout } from "@/lib/queries/planning";
import type { WorkoutState } from "@/lib/training/compliance";
import { describeSteps } from "@/lib/training/workout";
import { cn } from "@/lib/utils";

function NoPlan() {
  return (
    <p className="text-sm text-muted-foreground">
      No active plan.{" "}
      <Link href="/plan" className="underline underline-offset-2">
        Create one
      </Link>
    </p>
  );
}

function useActiveWeeks() {
  const { data: planning, isLoading } = usePlanning();
  const plan = planning?.active ?? null;
  const thisWeek = periodStart(todayLocal(), "week");
  const current = usePlanWeek(plan?.id ?? null, thisWeek);
  const next = usePlanWeek(plan?.id ?? null, addDays(thisWeek, 7));
  return {
    plan,
    loading: isLoading || (plan !== null && (current.isLoading || next.isLoading)),
    current: current.data,
    next: next.data,
  };
}

const OPEN: WorkoutState[] = ["today", "upcoming"];

export function NextWorkoutWidget() {
  const { plan, loading, current, next } = useActiveWeeks();
  if (loading) return <Skeleton className="h-full min-h-24 w-full" />;
  if (!plan) return <NoPlan />;
  const upcoming = [...(current?.days ?? []), ...(next?.days ?? [])]
    .flatMap((d) => d.workouts)
    .filter((w) => OPEN.includes(w.state));
  const [first, ...rest] = upcoming;
  if (!first) return <p className="text-sm text-muted-foreground">Nothing planned in the next two weeks.</p>;
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div>
        <div className="text-xs text-muted-foreground">
          {first.state === "today" ? "Today" : format(new Date(`${first.date}T12:00:00`), "EEEE d MMM")}
        </div>
        <div className="flex items-center gap-2 text-lg font-semibold">
          <SportIcon sport={first.sport} />
          <span className="truncate">{first.title}</span>
        </div>
        <div className="text-muted-foreground">
          {formatMinutes(first.durationS)}
          {first.steps?.length ? ` · ${describeSteps(first.steps)}` : ""}
        </div>
      </div>
      {rest.length > 0 && (
        <ul className="flex flex-col gap-0.5 border-t pt-2 text-muted-foreground">
          {rest.slice(0, 3).map((w) => (
            <li key={w.id} className="flex items-center gap-2 truncate">
              <SportIcon sport={w.sport} className="size-3.5" />
              {format(new Date(`${w.date}T12:00:00`), "EEE")} · {w.title} · {formatMinutes(w.durationS)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const STATE_STYLE: Partial<Record<WorkoutState, string>> = {
  done: "bg-status-done",
  longer: "bg-status-done",
  partial: "bg-status-partial",
  missed: "bg-status-missed",
  skipped: "bg-status-skipped",
};

function DayDots({ workouts }: { workouts: WeekWorkout[] }) {
  if (!workouts.length) return <span className="text-xs text-muted-foreground">rest</span>;
  return (
    <span className="flex flex-wrap justify-center gap-1">
      {workouts.map((w) => (
        <span
          key={w.id}
          title={`${w.title}: ${w.state}`}
          className={cn("size-2.5 rounded-full border", STATE_STYLE[w.state] ?? "bg-background")}
        />
      ))}
    </span>
  );
}

export function PlanWeekWidget() {
  const { plan, loading, current } = useActiveWeeks();
  if (loading) return <Skeleton className="h-full min-h-24 w-full" />;
  if (!plan) return <NoPlan />;
  if (!current) return null;
  const s = current.due;
  const today = todayLocal();
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="grid grid-cols-3 gap-3">
        <div>
          <div className="text-xs text-muted-foreground">Adherence</div>
          <div className="text-lg font-semibold">
            {s.adherence === null ? "–" : `${Math.round(s.adherence * 100)}%`}
          </div>
          <div className="text-xs text-muted-foreground">
            {s.execution === null ? `of ${formatMinutes(s.plannedS)} planned` : `executed ${s.execution}%`}
          </div>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">Key sessions</div>
          <div className="text-lg font-semibold">
            {s.keySessions.done}/{s.keySessions.total}
          </div>
        </div>
        <div>
          <div className="text-xs text-muted-foreground">Load</div>
          <div className="text-lg font-semibold">{current.summary.actualLoad}</div>
          <div className="text-xs text-muted-foreground">of {current.summary.plannedLoad} planned</div>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {current.days.map((d) => (
          <div
            key={d.date}
            className={cn("flex flex-col items-center gap-1 rounded py-1", d.date === today && "bg-muted")}
          >
            <span className="text-xs text-muted-foreground">{format(new Date(`${d.date}T12:00:00`), "EEEEE")}</span>
            <DayDots workouts={d.workouts} />
          </div>
        ))}
      </div>
      <p className="flex flex-wrap gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <span className="size-2 rounded-full bg-status-done" /> done
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="size-2 rounded-full bg-status-partial" /> partly
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="size-2 rounded-full bg-status-missed" /> missed
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="size-2 rounded-full border bg-background" /> to do
        </span>
      </p>
    </div>
  );
}
