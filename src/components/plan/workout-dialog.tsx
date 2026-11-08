"use client";

import { useMutation } from "@tanstack/react-query";
import { Download, Unlink } from "lucide-react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useActivities, useFitness } from "@/hooks/use-data";
import { usePlanning, useRefreshPlanning } from "@/hooks/use-planning";
import { fetchJson } from "@/lib/api";
import { addDays } from "@/lib/dates";
import { formatPercent } from "@/lib/metrics/units";
import { activityLabel, SPORT_LABELS, SPORTS, type Sport } from "@/lib/metrics/sport";
import type { WeekActivity, WeekWorkout } from "@/lib/queries/planning";
import type { PlannedWorkout } from "@/lib/contract/plans";
import type { Intensity } from "@/lib/training/estimate";
import { goalKind, type PlanGoal } from "@/lib/training/skeleton";
import {
  DEFAULT_INTENSITY,
  describeSteps,
  expandSpec,
  KIND_LABELS,
  KINDS,
  SPEC_ZONES,
  type SpecZone,
  type WorkoutSpec,
} from "@/lib/training/workout";

const ZONE_LABELS: Record<SpecZone, string> = {
  E: "E · easy pace",
  M: "M · marathon pace",
  T: "T · threshold pace",
  I: "I · interval pace",
  R: "R · repetition pace",
  Z1: "Z1 heart rate",
  Z2: "Z2 heart rate",
  Z3: "Z3 heart rate",
  Z4: "Z4 heart rate",
  Z5: "Z5 heart rate",
  hills: "Hills (Z4, uphill)",
};
const STRUCTURED: Sport[] = ["running", "cycling", "swimming"];
// How far from the planned day an activity can be picked as "done as".
const LINK_WINDOW_DAYS = 14;

// Why the session is there, and the numbers it was decided from.
function WhyThisSession({ rationale }: { rationale: NonNullable<PlannedWorkout["rationale"]> }) {
  return (
    <div className="grid gap-1.5 rounded-md border p-3 text-sm sm:col-span-2">
      <span className="font-medium">Why this session</span>
      <span>{rationale.purpose}</span>
      {rationale.text && (
        <span className="text-muted-foreground">
          {rationale.by === "review" ? "Weekly review" : "AI coach"}: {rationale.text}
        </span>
      )}
      <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
        {Object.entries(rationale.metrics).map(([name, value]) => (
          <span key={name}>
            {name} <b className="text-foreground">{value}</b>
          </span>
        ))}
      </span>
    </div>
  );
}

// What the week payload says about how a workout went.
type WorkoutOutcome = Partial<Pick<WeekWorkout, "execution" | "match" | "substitute">>;

// How well the session went, part by part, with what cost it points.
function ExecutionBreakdown({ w }: { w: WorkoutOutcome }) {
  const e = w.execution;
  if (!e || !w.match) return null;
  return (
    <div className="grid gap-1.5 rounded-md border bg-muted/40 p-3 text-sm sm:col-span-2">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-medium">Execution {e.score}%</span>
        <span className="text-xs text-muted-foreground">
          volume {formatPercent(e.volume)} · intensity {formatPercent(e.intensity)} · specificity{" "}
          {formatPercent(e.specificity)}
        </span>
      </div>
      <span className="text-xs text-muted-foreground">
        {w.substitute ? "Stood in for by" : "Done as"} {activityLabel(w.match.activity)} on {w.match.activity.date}
        {w.match.manual ? " (linked by hand)" : ""}
      </span>
      {e.notes.length > 0 && (
        <ul className="list-disc pl-4 text-xs text-muted-foreground">
          {e.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Form = {
  date: string;
  sport: Sport;
  kind: string;
  title: string;
  minutes: string;
  distanceKm: string;
  intensity: Intensity;
  fixed: boolean;
  description: string;
  structured: boolean;
  reps: string;
  workBy: "min" | "km";
  workValue: string;
  zone: SpecZone;
  recMin: string;
  activityId: string; // "" = automatic matching
};

function initialForm(workout: PlannedWorkout | undefined, date: string): Form {
  const w = workout?.spec?.work;
  return {
    date: workout?.date ?? date,
    sport: workout?.sport ?? "running",
    kind: workout?.kind ?? "easy",
    title: workout?.title ?? "Easy run",
    minutes: workout?.durationS ? String(Math.round(workout.durationS / 60)) : "45",
    distanceKm: workout?.distanceM ? String(workout.distanceM / 1000) : "",
    intensity: workout?.intensity ?? "low",
    fixed: workout?.fixed ?? false,
    description: workout?.description ?? "",
    structured: Boolean(w),
    reps: w ? String(w.reps) : "5",
    workBy: w?.km !== undefined ? "km" : "min",
    workValue: w ? String(w.km ?? w.min) : "3",
    zone: w?.zone ?? "I",
    recMin: w?.recMin !== undefined ? String(w.recMin) : "2",
    activityId: workout?.activityId ? String(workout.activityId) : "",
  };
}

const defaultTitle = (sport: Sport, kind: string) =>
  sport === "running"
    ? `${KIND_LABELS[kind] ?? kind} run`
    : sport === "cycling"
      ? `${KIND_LABELS[kind] ?? kind} ride`
      : (KIND_LABELS[kind] ?? SPORT_LABELS[sport]);

function specOf(f: Form): WorkoutSpec | null {
  const min = Math.round(Number(f.minutes));
  if (!(min >= 5)) return null;
  const value = Number(f.workValue);
  const work =
    f.structured && STRUCTURED.includes(f.sport) && value > 0
      ? {
          reps: Math.max(1, Math.round(Number(f.reps) || 1)),
          [f.workBy]: value,
          zone: f.zone,
          ...(Number(f.recMin) > 0 ? { recMin: Number(f.recMin) } : {}),
        }
      : undefined;
  return { sport: f.sport, kind: f.kind, min, ...(work ? { work: work as WorkoutSpec["work"] } : {}) };
}

export function WorkoutDialog({
  planId,
  open,
  onOpenChange,
  date,
  workout,
  candidates = [],
}: {
  planId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
  workout?: PlannedWorkout & WorkoutOutcome;
  candidates?: WeekActivity[];
}) {
  const refresh = useRefreshPlanning();
  const { data: fitness } = useFitness();
  const { data: allActivities } = useActivities();
  const [form, setForm] = useState<Form>(() => initialForm(workout, date));
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const spec = specOf(form);
  // The same zones the server uses when it saves: trail plans follow heart rate.
  const { data: planning } = usePlanning();
  const goalId = planning?.plans.find((p) => p.id === planId)?.goalId;
  const goal = planning?.goals.find((g) => g.id === goalId) ?? null;
  const trail = goalKind(goal as PlanGoal | null).trail;
  const preview = spec
    ? describeSteps(
        expandSpec(spec, { paces: fitness?.paces ?? null, hrBounds: fitness?.zones?.hrBounds ?? null, trail }),
      )
    : null;

  const changeKind = (kind: string, sport = form.sport) =>
    set({
      kind,
      sport,
      intensity: DEFAULT_INTENSITY[kind] ?? "low",
      title: form.title && form.title !== defaultTitle(form.sport, form.kind) ? form.title : defaultTitle(sport, kind),
    });

  const payload = () => ({
    date: form.date,
    sport: form.sport,
    kind: form.kind,
    title: form.title.trim() || defaultTitle(form.sport, form.kind),
    description: form.description.trim() || null,
    spec,
    durationS: spec ? spec.min * 60 : null,
    distanceM: form.distanceKm ? Number(form.distanceKm) * 1000 : null,
    intensity: form.intensity,
    fixed: form.fixed,
    activityId: form.activityId ? Number(form.activityId) : null,
  });

  const done = (message: string) => {
    refresh();
    onOpenChange(false);
    toast.success(message);
  };
  const save = useMutation({
    mutationFn: () =>
      fetchJson(workout ? `/api/workouts/${workout.id}` : `/api/plans/${planId}/workouts`, {
        method: workout ? "PATCH" : "POST",
        // Steps are always rebuilt on the server from the spec, with today's paces.
        body: JSON.stringify({ ...payload(), steps: null }),
      }),
    onSuccess: () => done(workout ? "Workout saved" : "Workout added"),
    onError: (e) => toast.error(e.message),
  });
  const toggleSkip = useMutation({
    mutationFn: () =>
      fetchJson(`/api/workouts/${workout!.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: workout!.status === "skipped" ? "planned" : "skipped" }),
      }),
    onSuccess: () => done(workout!.status === "skipped" ? "Workout restored" : "Workout skipped"),
    onError: (e) => toast.error(e.message),
  });
  const unlink = useMutation({
    mutationFn: (activityId: number) =>
      fetchJson(`/api/workouts/${workout!.id}`, {
        method: "PATCH",
        body: JSON.stringify({ excludeActivityId: activityId }),
      }),
    onSuccess: () => done("Unlinked: that activity no longer counts for this workout"),
    onError: (e) => toast.error(e.message),
  });
  // Any activity within two weeks of the planned day, plus the week's own, newest first.
  const linkable = (() => {
    const day = workout?.date ?? date;
    const near = (allActivities ?? [])
      .filter((a) => {
        const d = a.startLocal.slice(0, 10);
        return d >= addDays(day, -LINK_WINDOW_DAYS) && d <= addDays(day, LINK_WINDOW_DAYS);
      })
      .map((a) => ({ id: a.id, date: a.startLocal.slice(0, 10), label: a.name ?? a.typeKey }));
    const seen = new Set(near.map((a) => a.id));
    const extra = candidates
      .filter((a) => !seen.has(a.id))
      .map((a) => ({ id: a.id, date: a.date, label: a.name ?? a.typeKey }));
    return [...near, ...extra].sort((a, b) => b.date.localeCompare(a.date));
  })();
  const remove = useMutation({
    mutationFn: () => fetchJson(`/api/workouts/${workout!.id}`, { method: "DELETE" }),
    onSuccess: () => done("Workout deleted"),
    onError: (e) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{workout ? "Edit workout" : "Add a workout"}</DialogTitle>
          <DialogDescription>
            {workout?.source && workout.source !== "manual"
              ? "Edited workouts are kept when the plan is regenerated."
              : "Paces and heart rates come from your current fitness."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="w-date">Date</Label>
            <Input id="w-date" type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label>Sport</Label>
            <Select value={form.sport} onValueChange={(sport) => changeKind(KINDS[sport as Sport][0], sport as Sport)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SPORTS.map((s) => (
                  <SelectItem key={s} value={s}>
                    {SPORT_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label>Type</Label>
            <Select value={form.kind} onValueChange={(kind) => changeKind(kind)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KINDS[form.sport].map((k) => (
                  <SelectItem key={k} value={k}>
                    {KIND_LABELS[k] ?? k}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="w-title">Title</Label>
            <Input id="w-title" maxLength={80} value={form.title} onChange={(e) => set({ title: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="w-min">Duration (min)</Label>
            <Input
              id="w-min"
              type="number"
              inputMode="numeric"
              min={5}
              max={600}
              value={form.minutes}
              onChange={(e) => set({ minutes: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="w-km">Distance (km, optional)</Label>
            <Input
              id="w-km"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.1"
              value={form.distanceKm}
              onChange={(e) => set({ distanceKm: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label>Intensity</Label>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={form.intensity}
              onValueChange={(v) => v && set({ intensity: v as Intensity })}
            >
              <ToggleGroupItem value="low">Low</ToggleGroupItem>
              <ToggleGroupItem value="moderate">Moderate</ToggleGroupItem>
              <ToggleGroupItem value="high">High</ToggleGroupItem>
            </ToggleGroup>
          </div>

          {STRUCTURED.includes(form.sport) && (
            <div className="grid gap-3 rounded-lg border bg-muted/40 p-3 sm:col-span-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <Switch size="sm" checked={form.structured} onCheckedChange={(structured) => set({ structured })} />
                Main set (intervals, tempo, hills)
              </label>
              {form.structured && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-[5rem_1fr_1fr_6rem]">
                  <div className="grid gap-1.5">
                    <Label htmlFor="w-reps">Repeats</Label>
                    <Input
                      id="w-reps"
                      type="number"
                      min={1}
                      max={30}
                      value={form.reps}
                      onChange={(e) => set({ reps: e.target.value })}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="w-work">Each</Label>
                    <div className="flex gap-1">
                      <Input
                        id="w-work"
                        type="number"
                        min={0}
                        step="0.25"
                        className="min-w-14 flex-1"
                        value={form.workValue}
                        onChange={(e) => set({ workValue: e.target.value })}
                      />
                      <ToggleGroup
                        type="single"
                        variant="outline"
                        size="sm"
                        value={form.workBy}
                        onValueChange={(v) => v && set({ workBy: v as "min" | "km" })}
                      >
                        <ToggleGroupItem value="min">min</ToggleGroupItem>
                        <ToggleGroupItem value="km">km</ToggleGroupItem>
                      </ToggleGroup>
                    </div>
                  </div>
                  <div className="grid gap-1.5">
                    <Label>At</Label>
                    <Select value={form.zone} onValueChange={(zone) => set({ zone: zone as SpecZone })}>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SPEC_ZONES.map((z) => (
                          <SelectItem key={z} value={z}>
                            {ZONE_LABELS[z]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="w-rec">Recovery (min)</Label>
                    <Input
                      id="w-rec"
                      type="number"
                      min={0}
                      max={15}
                      step="0.5"
                      value={form.recMin}
                      onChange={(e) => set({ recMin: e.target.value })}
                    />
                  </div>
                </div>
              )}
              {preview && <p className="text-xs text-muted-foreground">{preview}</p>}
            </div>
          )}

          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="w-desc">Notes</Label>
            <Textarea
              id="w-desc"
              rows={2}
              maxLength={1000}
              value={form.description}
              onChange={(e) => set({ description: e.target.value })}
            />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Switch size="sm" checked={form.fixed} onCheckedChange={(fixed) => set({ fixed })} />
            Fixed commitment (e.g. a padel match): generated plans plan around it
          </label>
          {workout?.rationale && <WhyThisSession rationale={workout.rationale} />}
          {workout && <ExecutionBreakdown w={workout} />}
          {workout && linkable.length > 0 && (
            <div className="grid gap-1.5 sm:col-span-2">
              <Label>Done as</Label>
              <Select
                value={form.activityId || "auto"}
                onValueChange={(v) => set({ activityId: v === "auto" ? "" : v })}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Match automatically</SelectItem>
                  {linkable.map((a) => (
                    <SelectItem key={a.id} value={String(a.id)}>
                      {a.date} · {a.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          {workout && (
            <div className="mr-auto flex gap-2">
              <Button
                variant="ghost"
                className="text-destructive"
                disabled={remove.isPending}
                onClick={() => remove.mutate()}
              >
                Delete
              </Button>
              <Button variant="outline" disabled={toggleSkip.isPending} onClick={() => toggleSkip.mutate()}>
                {workout.status === "skipped" ? "Restore" : "Skip"}
              </Button>
              {workout.match && (
                <Button
                  variant="outline"
                  disabled={unlink.isPending}
                  title="This activity was not this workout: never count it for it again"
                  onClick={() => unlink.mutate(workout.match!.activity.id)}
                >
                  <Unlink /> Unlink
                </Button>
              )}
              {/* Padel has no FIT workout to follow; every other sport does. */}
              {workout.sport !== "racket" && (
                <Button variant="ghost" asChild>
                  <a href={`/api/workouts/${workout.id}/fit`} download>
                    <Download /> FIT
                  </a>
                </Button>
              )}
            </div>
          )}
          <Button disabled={!spec || !form.date || save.isPending} onClick={() => save.mutate()}>
            {workout ? "Save" : "Add workout"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function WorkoutDialogTrigger({
  children,
  ...props
}: Omit<Parameters<typeof WorkoutDialog>[0], "open" | "onOpenChange"> & { children: (open: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {children(() => setOpen(true))}
      {open && <WorkoutDialog {...props} open={open} onOpenChange={setOpen} />}
    </>
  );
}
