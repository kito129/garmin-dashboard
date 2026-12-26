"use client";

import { format } from "date-fns";
import { Check, ChevronLeft, ChevronRight, X } from "lucide-react";
import type { ReactNode } from "react";
import { SportIcon } from "@/components/sport";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePlanWeeks } from "@/hooks/use-plans";
import type { PlanWeek } from "@/lib/contract/plans";
import type { WorkoutState } from "@/lib/training/compliance";
import { addDays, todayLocal } from "@/lib/dates";
import { activityLabel } from "@/lib/metrics/sport";
import { formatMinutes } from "@/lib/metrics/units";
import { calendarWeeks, dayLoads, shiftAnchor, type CalendarView, type DayLoad } from "@/lib/training/calendar";
import { PHASE_LABEL, type PlanSkeleton } from "@/lib/training/skeleton";
import { cn } from "@/lib/utils";

const MAX_LINES = 3;
const INTENSITY_DOT = {
  low: "bg-intensity-low",
  moderate: "bg-intensity-moderate",
  high: "bg-intensity-high",
} as const;
// Phone dots: the state colors of the chart palette (lib/chart-theme.ts), as Tailwind utilities.
const STATE_DOT: Partial<Record<WorkoutState, string>> = {
  done: "bg-status-done",
  longer: "bg-status-done",
  partial: "bg-status-partial",
  missed: "bg-status-missed",
  skipped: "bg-status-skipped",
};

// The same wording as the Week view's badges.
const STATE_LABEL: Partial<Record<WorkoutState, string>> = {
  done: "Done",
  partial: "Partly done",
  longer: "Done, longer",
  missed: "Missed",
  skipped: "Skipped",
  today: "Today",
};

const at = (date: string) => new Date(`${date}T12:00:00`);
const shortDay = (date: string) => format(at(date), "d MMM");
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function ViewSwitch({ value, onChange }: { value: CalendarView; onChange: (v: CalendarView) => void }) {
  const options: { id: CalendarView; label: string }[] = [
    { id: "week", label: "Week" },
    { id: "4w", label: "4 weeks" },
    { id: "month", label: "Month" },
  ];
  return (
    <div role="group" aria-label="Calendar view" className="flex gap-1">
      {options.map((o) => (
        <Button
          key={o.id}
          size="sm"
          variant={value === o.id ? "default" : "outline"}
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </Button>
      ))}
    </div>
  );
}

// Training load done against the load the plan asked for, as plain divs.
export function LoadBar({ done, planned, size }: { done: number; planned: number; size: "day" | "week" }) {
  if (planned === 0 && done === 0) return null;
  const text = planned > 0 ? `${done}/${planned}` : `${done}`;
  return (
    <div
      className={cn("flex flex-col gap-0.5", size === "day" ? "text-[10px]" : "text-xs")}
      title="Training load done / planned"
    >
      {planned > 0 && (
        <div className={cn("w-full overflow-hidden rounded-full bg-muted", size === "day" ? "h-1" : "h-1.5")}>
          <div className="h-full bg-status-done" style={{ width: `${Math.min(done / planned, 1) * 100}%` }} />
        </div>
      )}
      <span className="truncate text-muted-foreground tabular-nums" title={`Training load done / planned: ${text}`}>
        {text}
      </span>
    </div>
  );
}

type Day = PlanWeek["days"][number];
type Unplanned = Day["unplanned"][number];

const unplannedTitle = (a: Unplanned) =>
  a.countsToward ? `Counts for the week of ${shortDay(a.countsToward)}` : "Unplanned activity";

function DayCell({ day, load, label, dim }: { day: Day; load: DayLoad | undefined; label: string; dim?: boolean }) {
  const today = day.date === todayLocal();
  const lines = [
    ...day.workouts.map((w) => ({ kind: "workout" as const, w })),
    ...day.unplanned.map((a) => ({ kind: "unplanned" as const, a })),
  ];
  return (
    <div
      className={cn(
        "flex min-h-12 min-w-0 flex-col gap-1 rounded-md border p-1 md:min-h-20",
        today && "border-brand",
        dim && "opacity-50",
      )}
    >
      <span className={cn("text-xs", today ? "font-medium text-foreground" : "text-muted-foreground")}>{label}</span>
      <div className="hidden flex-col gap-0.5 md:flex">
        {lines.slice(0, MAX_LINES).map((l) =>
          l.kind === "workout" ? (
            <span
              key={`w${l.w.id}`}
              title={l.w.title}
              className={cn("flex items-center gap-1 text-xs", l.w.state === "skipped" && "line-through opacity-60")}
            >
              <SportIcon sport={l.w.sport} className="size-3" />
              <span className={cn("size-2 shrink-0 rounded-full", INTENSITY_DOT[l.w.intensity])} aria-hidden />
              <span className="tabular-nums">{l.w.durationS ? formatMinutes(l.w.durationS) : "–"}</span>
              {(l.w.state === "done" || l.w.state === "longer") && (
                <Check className="ml-auto size-3 text-status-done" aria-label="Done" />
              )}
              {l.w.state === "partial" && (
                <Check className="ml-auto size-3 text-status-partial" aria-label="Partly done" />
              )}
              {l.w.state === "missed" && <X className="ml-auto size-3 text-status-missed" aria-label="Missed" />}
            </span>
          ) : (
            <span
              key={`a${l.a.id}`}
              title={unplannedTitle(l.a)}
              className="flex items-center gap-1 rounded border border-dashed px-0.5 text-xs text-muted-foreground"
            >
              <SportIcon sport={l.a.sport} className="size-3" />
              <span className="tabular-nums">{l.a.seconds ? formatMinutes(l.a.seconds) : "–"}</span>
            </span>
          ),
        )}
        {lines.length > MAX_LINES && (
          <span className="text-xs text-muted-foreground">+{lines.length - MAX_LINES} more</span>
        )}
      </div>
      <div className="flex flex-wrap gap-0.5 md:hidden">
        {lines.map((l) =>
          l.kind === "workout" ? (
            <span
              key={`w${l.w.id}`}
              role="img"
              aria-label={`${l.w.title}, ${STATE_LABEL[l.w.state] ?? "Planned"}`}
              className={cn("size-2 rounded-full", STATE_DOT[l.w.state] ?? "bg-muted-foreground")}
              title={l.w.title}
            />
          ) : (
            <span
              key={`a${l.a.id}`}
              role="img"
              aria-label={`${activityLabel(l.a)}, unplanned`}
              className="size-2 rounded-full border border-dashed border-muted-foreground"
              title={unplannedTitle(l.a)}
            />
          ),
        )}
      </div>
      {load && (
        <div className="hidden md:block">
          <LoadBar done={load.done} planned={load.planned} size="day" />
        </div>
      )}
    </div>
  );
}

function OpenWeek({
  weekStart,
  onOpenWeek,
  children,
}: {
  weekStart: string;
  onOpenWeek: (w: string) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={`Open the week of ${shortDay(weekStart)}`}
      onClick={() => onOpenWeek(weekStart)}
      className="rounded-md text-left text-xs font-medium hover:underline"
    >
      {children}
    </button>
  );
}

export function PlanCalendar({
  planId,
  view,
  anchor,
  onAnchorChange,
  onOpenWeek,
  skeleton,
  viewSwitch,
}: {
  planId: number;
  view: "4w" | "month";
  anchor: string;
  onAnchorChange: (date: string) => void;
  onOpenWeek: (weekStart: string) => void;
  skeleton: PlanSkeleton | null;
  viewSwitch: ReactNode;
}) {
  const weekStarts = calendarWeeks(anchor, view);
  const results = usePlanWeeks(planId, weekStarts);
  const unit = view === "month" ? "month" : "4 weeks";
  const label =
    view === "month"
      ? format(at(anchor), "MMMM yyyy")
      : `${shortDay(weekStarts[0])} – ${format(at(addDays(weekStarts[weekStarts.length - 1], 6)), "d MMM yyyy")}`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="icon"
          variant="outline"
          className="size-8"
          aria-label={`Previous ${unit}`}
          onClick={() => onAnchorChange(shiftAnchor(anchor, view, -1))}
        >
          <ChevronLeft />
        </Button>
        <Button size="sm" variant="outline" onClick={() => onAnchorChange(todayLocal())}>
          Today
        </Button>
        <Button
          size="icon"
          variant="outline"
          className="size-8"
          aria-label={`Next ${unit}`}
          onClick={() => onAnchorChange(shiftAnchor(anchor, view, 1))}
        >
          <ChevronRight />
        </Button>
        <span className="text-sm font-medium">{label}</span>
        {viewSwitch}
      </div>

      {view === "month" && (
        <div className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] gap-1 text-xs text-muted-foreground md:grid-cols-[7rem_repeat(7,minmax(0,1fr))]">
          <span />
          {weekdays.map((d) => (
            <span key={d} className="px-1">
              {d}
            </span>
          ))}
        </div>
      )}

      {weekStarts.map((weekStart, i) => {
        const week = results[i]?.data;
        if (!week) {
          return results[i]?.isError ? (
            <p key={weekStart} className="text-sm text-destructive">
              Could not load the week of {shortDay(weekStart)}.
            </p>
          ) : (
            <Skeleton key={weekStart} className="h-24" />
          );
        }
        const loads = dayLoads(week);
        const s = week.summary;
        if (view === "month") {
          return (
            <div
              key={weekStart}
              className="grid grid-cols-[3.5rem_repeat(7,minmax(0,1fr))] gap-1 md:grid-cols-[7rem_repeat(7,minmax(0,1fr))]"
            >
              <div className="flex flex-col gap-1">
                <OpenWeek weekStart={weekStart} onOpenWeek={onOpenWeek}>
                  {shortDay(weekStart)}
                </OpenWeek>
                <LoadBar done={s.actualLoad} planned={s.plannedLoad} size="week" />
              </div>
              {week.days.map((day) => (
                <DayCell
                  key={day.date}
                  day={day}
                  load={loads[day.date]}
                  label={format(at(day.date), "d")}
                  dim={day.date.slice(0, 7) !== anchor.slice(0, 7)}
                />
              ))}
            </div>
          );
        }
        const sw = skeleton?.weeks.find((w) => w.weekStart === weekStart);
        return (
          <div
            key={weekStart}
            className="flex cursor-pointer flex-col gap-1 rounded-lg border bg-muted/20 p-2 hover:bg-muted/40"
            onClick={() => onOpenWeek(weekStart)}
          >
            <div className="flex flex-wrap items-center gap-2">
              <OpenWeek weekStart={weekStart} onOpenWeek={onOpenWeek}>
                {shortDay(weekStart)} – {shortDay(addDays(weekStart, 6))}
              </OpenWeek>
              {sw && (
                <Badge variant="secondary">
                  Week {sw.index} · {PHASE_LABEL[sw.phase]}
                </Badge>
              )}
              <span className="text-xs text-muted-foreground" title="Time done / planned">
                {formatMinutes(s.doneS)} / {formatMinutes(s.plannedS)}
              </span>
              <div className="ml-auto w-32">
                <LoadBar done={s.actualLoad} planned={s.plannedLoad} size="week" />
              </div>
            </div>
            <div className="grid grid-cols-7 gap-1">
              {week.days.map((day) => (
                <DayCell key={day.date} day={day} load={loads[day.date]} label={format(at(day.date), "EEE d")} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
