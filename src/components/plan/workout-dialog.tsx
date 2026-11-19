"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Download, Unlink } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { searchQuery } from "@/hooks/use-activities";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  useDeleteWorkout,
  useSaveWorkout,
  useSetWorkoutStatus,
  useUnlinkActivity,
  workoutPreviewQuery,
} from "@/hooks/use-workouts";
import { addDays } from "@/lib/dates";
import { defaultTitle, initialForm, specOf, STRUCTURED, workoutForm } from "@/lib/forms/workout";
import { formatPercent } from "@/lib/metrics/units";
import { activityLabel, SPORT_LABELS, SPORTS, type Sport } from "@/lib/metrics/sport";
import type { WeekActivity, WeekWorkout } from "@/lib/contract/plans";
import type { PlannedWorkout } from "@/lib/contract/plans";
import { DEFAULT_INTENSITY, KIND_LABELS, KINDS, SPEC_ZONES, specSchema, type SpecZone } from "@/lib/training/workout";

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

type WorkoutFormValues = z.input<typeof workoutForm>;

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
  const {
    register,
    control,
    handleSubmit,
    getValues,
    setValue,
    trigger,
    formState: { errors, isValid },
  } = useForm<WorkoutFormValues, unknown, z.output<typeof workoutForm>>({
    resolver: zodResolver(workoutForm),
    mode: "onTouched",
    // The dialog mounts only while open, so these are read once per opening.
    defaultValues: initialForm(workout, date),
  });
  const [sport, kind, minutes, structured, reps, workBy, workValue, zone, recMin] = useWatch({
    control,
    name: ["sport", "kind", "minutes", "structured", "reps", "workBy", "workValue", "zone", "recMin"],
  });
  const spec = specOf({ sport, kind, minutes, structured, reps, workBy, workValue, zone, recMin });
  // The server expands the spec with the plan's zones, as it does when it saves. Only the settled
  // spec (as text, so its identity is stable) goes to the server, and only once it is valid.
  const settled = useDebouncedValue(JSON.stringify(spec), 250);
  const settledSpec = useMemo(() => specSchema.safeParse(JSON.parse(settled)).data ?? null, [settled]);
  const specValid = specSchema.safeParse(spec).success;
  const { data: preview } = useQuery({
    ...workoutPreviewQuery(settledSpec, planId),
    enabled: open && specValid && settledSpec !== null && STRUCTURED.includes(sport),
  });

  const changeKind = (kind: string, sport = getValues("sport")) => {
    const f = getValues();
    const title = f.title && f.title !== defaultTitle(f.sport, f.kind) ? f.title : defaultTitle(sport, kind);
    setValue("sport", sport, { shouldValidate: true });
    setValue("kind", kind, { shouldValidate: true });
    setValue("intensity", DEFAULT_INTENSITY[kind] ?? "low", { shouldValidate: true });
    setValue("title", title, { shouldValidate: true });
  };

  const done = (message: string) => {
    onOpenChange(false);
    toast.success(message);
  };
  const save = useSaveWorkout(planId, workout?.id);
  const toggleSkip = useSetWorkoutStatus(workout?.id);
  const unlink = useUnlinkActivity(workout?.id);

  // Any activity within two weeks of the planned day, plus the week's own, newest first.
  const day = workout?.date ?? date;
  const { data: nearby } = useQuery(
    searchQuery({ from: addDays(day, -LINK_WINDOW_DAYS), to: addDays(day, LINK_WINDOW_DAYS), limit: null }),
  );
  const linkable = (() => {
    const near = (nearby?.rows ?? []).map((a) => ({
      id: a.id,
      date: a.startLocal.slice(0, 10),
      label: a.name ?? a.typeKey,
    }));
    const seen = new Set(near.map((a) => a.id));
    const extra = candidates
      .filter((a) => !seen.has(a.id))
      .map((a) => ({ id: a.id, date: a.date, label: a.name ?? a.typeKey }));
    return [...near, ...extra].sort((a, b) => b.date.localeCompare(a.date));
  })();
  const remove = useDeleteWorkout(workout?.id);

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

        <form
          className="contents"
          noValidate
          onSubmit={handleSubmit((values) =>
            save.mutate(values, { onSuccess: () => done(workout ? "Workout saved" : "Workout added") }),
          )}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field data-invalid={!!errors.date}>
              <FieldLabel htmlFor="w-date">Date</FieldLabel>
              <Input id="w-date" type="date" aria-invalid={!!errors.date} {...register("date")} />
              <FieldError errors={[errors.date]} />
            </Field>
            <Field>
              <FieldLabel htmlFor="w-sport">Sport</FieldLabel>
              <Controller
                control={control}
                name="sport"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={(s) => changeKind(KINDS[s as Sport][0], s as Sport)}>
                    <SelectTrigger id="w-sport" ref={field.ref} onBlur={field.onBlur} className="w-full">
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
                )}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="w-kind">Type</FieldLabel>
              <Controller
                control={control}
                name="kind"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={(k) => changeKind(k)}>
                    <SelectTrigger id="w-kind" ref={field.ref} onBlur={field.onBlur} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {KINDS[sport].map((k) => (
                        <SelectItem key={k} value={k}>
                          {KIND_LABELS[k] ?? k}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <Field data-invalid={!!errors.title}>
              <FieldLabel htmlFor="w-title">Title</FieldLabel>
              <Input id="w-title" maxLength={80} aria-invalid={!!errors.title} {...register("title")} />
              <FieldError errors={[errors.title]} />
            </Field>
            <Field data-invalid={!!errors.minutes}>
              <FieldLabel htmlFor="w-min">Duration (min)</FieldLabel>
              <Input
                id="w-min"
                type="number"
                inputMode="numeric"
                min={5}
                max={600}
                aria-invalid={!!errors.minutes}
                {...register("minutes")}
              />
              <FieldError errors={[errors.minutes]} />
            </Field>
            <Field data-invalid={!!errors.distanceKm}>
              <FieldLabel htmlFor="w-km">Distance (km, optional)</FieldLabel>
              <Input
                id="w-km"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.1"
                aria-invalid={!!errors.distanceKm}
                {...register("distanceKm")}
              />
              <FieldError errors={[errors.distanceKm]} />
            </Field>
            <Field className="sm:col-span-2">
              <FieldLabel>Intensity</FieldLabel>
              <Controller
                control={control}
                name="intensity"
                render={({ field }) => (
                  <ToggleGroup
                    ref={field.ref}
                    type="single"
                    variant="outline"
                    size="sm"
                    value={field.value}
                    onValueChange={(v) => v && field.onChange(v)}
                    onBlur={field.onBlur}
                  >
                    <ToggleGroupItem value="low">Low</ToggleGroupItem>
                    <ToggleGroupItem value="moderate">Moderate</ToggleGroupItem>
                    <ToggleGroupItem value="high">High</ToggleGroupItem>
                  </ToggleGroup>
                )}
              />
            </Field>

            {STRUCTURED.includes(sport) && (
              <div className="grid gap-3 rounded-lg border bg-muted/40 p-3 sm:col-span-2">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Controller
                    control={control}
                    name="structured"
                    render={({ field }) => (
                      <Switch
                        ref={field.ref}
                        size="sm"
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        onBlur={field.onBlur}
                      />
                    )}
                  />
                  Main set (intervals, tempo, hills)
                </label>
                {structured && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-[5rem_1fr_1fr_6rem]">
                    <Field data-invalid={!!errors.reps}>
                      <FieldLabel htmlFor="w-reps">Repeats</FieldLabel>
                      <Input
                        id="w-reps"
                        type="number"
                        min={1}
                        max={30}
                        aria-invalid={!!errors.reps}
                        {...register("reps")}
                      />
                      <FieldError errors={[errors.reps]} />
                    </Field>
                    <Field data-invalid={!!errors.workValue}>
                      <FieldLabel htmlFor="w-work">Each</FieldLabel>
                      <div className="flex gap-1">
                        <Input
                          id="w-work"
                          type="number"
                          min={0}
                          step="0.25"
                          className="min-w-14 flex-1"
                          aria-invalid={!!errors.workValue}
                          {...register("workValue")}
                        />
                        <Controller
                          control={control}
                          name="workBy"
                          render={({ field }) => (
                            <ToggleGroup
                              ref={field.ref}
                              type="single"
                              variant="outline"
                              size="sm"
                              value={field.value}
                              onValueChange={(v) => {
                                if (!v) return;
                                field.onChange(v);
                                // The same number can fit in minutes and not in km.
                                void trigger("workValue");
                              }}
                              onBlur={field.onBlur}
                            >
                              <ToggleGroupItem value="min">min</ToggleGroupItem>
                              <ToggleGroupItem value="km">km</ToggleGroupItem>
                            </ToggleGroup>
                          )}
                        />
                      </div>
                      <FieldError errors={[errors.workValue]} />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="w-zone">At</FieldLabel>
                      <Controller
                        control={control}
                        name="zone"
                        render={({ field }) => (
                          <Select value={field.value} onValueChange={field.onChange}>
                            <SelectTrigger id="w-zone" ref={field.ref} onBlur={field.onBlur} className="w-full">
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
                        )}
                      />
                    </Field>
                    <Field data-invalid={!!errors.recMin}>
                      <FieldLabel htmlFor="w-rec">Recovery (min)</FieldLabel>
                      <Input
                        id="w-rec"
                        type="number"
                        min={0}
                        max={15}
                        step="0.5"
                        aria-invalid={!!errors.recMin}
                        {...register("recMin")}
                      />
                      <FieldError errors={[errors.recMin]} />
                    </Field>
                  </div>
                )}
                {specValid && preview && <p className="text-xs text-muted-foreground">{preview.text}</p>}
              </div>
            )}

            <Field className="sm:col-span-2">
              <FieldLabel htmlFor="w-desc">Notes</FieldLabel>
              <Textarea id="w-desc" rows={2} maxLength={1000} {...register("description")} />
            </Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <Controller
                control={control}
                name="fixed"
                render={({ field }) => (
                  <Switch
                    ref={field.ref}
                    size="sm"
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                )}
              />
              Fixed commitment (e.g. a padel match): generated plans plan around it
            </label>
            {workout?.rationale && <WhyThisSession rationale={workout.rationale} />}
            {workout && <ExecutionBreakdown w={workout} />}
            {workout && linkable.length > 0 && (
              <Field className="sm:col-span-2">
                <FieldLabel htmlFor="w-activity">Done as</FieldLabel>
                <Controller
                  control={control}
                  name="activityId"
                  render={({ field }) => (
                    <Select value={field.value || "auto"} onValueChange={(v) => field.onChange(v === "auto" ? "" : v)}>
                      <SelectTrigger id="w-activity" ref={field.ref} onBlur={field.onBlur} className="w-full">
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
                  )}
                />
              </Field>
            )}
            {errors.root && <FieldError className="sm:col-span-2">{errors.root.message}</FieldError>}
          </div>

          <DialogFooter className="gap-2">
            {workout && (
              <div className="mr-auto flex gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive"
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(undefined, { onSuccess: () => done("Workout deleted") })}
                >
                  Delete
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={toggleSkip.isPending}
                  onClick={() =>
                    toggleSkip.mutate(workout!.status === "skipped" ? "planned" : "skipped", {
                      onSuccess: () => done(workout!.status === "skipped" ? "Workout restored" : "Workout skipped"),
                    })
                  }
                >
                  {workout.status === "skipped" ? "Restore" : "Skip"}
                </Button>
                {workout.match && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={unlink.isPending}
                    title="This activity was not this workout: never count it for it again"
                    onClick={() =>
                      unlink.mutate(workout.match!.activity.id, {
                        onSuccess: () => done("Unlinked: that activity no longer counts for this workout"),
                      })
                    }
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
            <Button type="submit" disabled={!isValid || save.isPending}>
              {workout ? "Save" : "Add workout"}
            </Button>
          </DialogFooter>
        </form>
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
