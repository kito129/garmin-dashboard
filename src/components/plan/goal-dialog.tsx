"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Switch } from "@/components/ui/switch";
import { referencesQuery } from "@/hooks/use-activities";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useDeleteGoal, useSaveGoal } from "@/hooks/use-goals";
import { errorToast } from "@/lib/api";
import { DATE_RE } from "@/lib/dates";
import { goalForm } from "@/lib/forms/goal";
import { cn } from "@/lib/utils";
import { SPORT_LABELS } from "@/lib/metrics/sport";
import { formatDate, formatDuration } from "@/lib/metrics/units";
import { type Goal, GOAL_SPORTS } from "@/lib/contract/plans";

const sportLabel = (s: string) => (s === "multisport" ? "Multisport" : SPORT_LABELS[s as keyof typeof SPORT_LABELS]);

type GoalFormValues = z.input<typeof goalForm>;

function GoalForm({ goal, done }: { goal?: Goal; done: () => void }) {
  const save = useSaveGoal(goal?.id);
  const remove = useDeleteGoal(goal?.id);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isValid },
  } = useForm<GoalFormValues, unknown, z.output<typeof goalForm>>({
    resolver: zodResolver(goalForm),
    mode: "onTouched",
    defaultValues: {
      name: goal?.name ?? "",
      sport: (goal?.sport ?? "running") as GoalFormValues["sport"],
      eventDate: goal?.eventDate ?? "",
      distanceKm: goal?.distanceM ? String(goal.distanceM / 1000) : "",
      elevGainM: goal?.elevGainM ? String(goal.elevGainM) : "",
      targetTime: goal?.targetTimeS ? formatDuration(goal.targetTimeS) : "",
      priority: goal?.priority ?? "A",
      notes: goal?.notes ?? "",
      tentative: goal?.dateStatus === "tentative",
      referenceActivityId: goal?.referenceActivityId ? String(goal.referenceActivityId) : "",
    },
  });
  // Efforts of the same sport before the event, near its distance when it has one, and always the one
  // already chosen; the server filters them. Typing a distance waits for a pause.
  const [sport, typedKm, eventDate] = useWatch({ control, name: ["sport", "distanceKm", "eventDate"] });
  const distanceKm = useDebouncedValue(Number(typedKm) || undefined, 250);
  const {
    data: referenceChoices = [],
    error: referencesError,
    isPlaceholderData,
  } = useQuery(
    referencesQuery({
      sport,
      distanceKm,
      before: DATE_RE.test(eventDate) ? eventDate : undefined,
      includeId: goal?.referenceActivityId ?? undefined,
    }),
  );

  return (
    <form
      className="contents"
      noValidate
      onSubmit={handleSubmit((values) =>
        save.mutate(values, {
          onSuccess: () => {
            done();
            toast.success(goal ? "Goal saved" : "Goal added");
          },
        }),
      )}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field className="sm:col-span-2" data-invalid={!!errors.name}>
          <FieldLabel htmlFor="goal-name">Name</FieldLabel>
          <Input
            id="goal-name"
            maxLength={80}
            placeholder="e.g. Sgamelaa 2027"
            aria-invalid={!!errors.name}
            {...register("name")}
          />
          <FieldError errors={[errors.name]} />
        </Field>
        <Field data-invalid={!!errors.sport}>
          <FieldLabel htmlFor="goal-sport">Sport</FieldLabel>
          <Controller
            control={control}
            name="sport"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="goal-sport" ref={field.ref} onBlur={field.onBlur} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {GOAL_SPORTS.map((s) => (
                    <SelectItem key={s} value={s}>
                      {sportLabel(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          <FieldError errors={[errors.sport]} />
        </Field>
        <Field data-invalid={!!errors.eventDate}>
          <FieldLabel htmlFor="goal-date">Date</FieldLabel>
          <Input id="goal-date" type="date" aria-invalid={!!errors.eventDate} {...register("eventDate")} />
          <FieldError errors={[errors.eventDate]} />
        </Field>
        <Field data-invalid={!!errors.distanceKm}>
          <FieldLabel htmlFor="goal-distance">Distance (km)</FieldLabel>
          <Input
            id="goal-distance"
            type="number"
            inputMode="decimal"
            min={0}
            step="0.1"
            aria-invalid={!!errors.distanceKm}
            {...register("distanceKm")}
          />
          <FieldError errors={[errors.distanceKm]} />
        </Field>
        <Field data-invalid={!!errors.elevGainM}>
          <FieldLabel htmlFor="goal-elevation">Elevation gain (m)</FieldLabel>
          <Input
            id="goal-elevation"
            type="number"
            inputMode="numeric"
            min={0}
            aria-invalid={!!errors.elevGainM}
            {...register("elevGainM")}
          />
          <FieldError errors={[errors.elevGainM]} />
        </Field>
        <Field data-invalid={!!errors.targetTime}>
          <FieldLabel htmlFor="goal-time">Target time (h:mm:ss)</FieldLabel>
          <Input id="goal-time" placeholder="optional" aria-invalid={!!errors.targetTime} {...register("targetTime")} />
          <FieldError errors={[errors.targetTime]} />
        </Field>
        <Field data-invalid={!!errors.priority}>
          <FieldLabel>Priority</FieldLabel>
          <Controller
            control={control}
            name="priority"
            render={({ field }) => (
              <ToggleGroup
                ref={field.ref}
                type="single"
                variant="outline"
                size="sm"
                value={field.value}
                onValueChange={(p) => p && field.onChange(p)}
                onBlur={field.onBlur}
              >
                <ToggleGroupItem value="A">A · main</ToggleGroupItem>
                <ToggleGroupItem value="B">B</ToggleGroupItem>
                <ToggleGroupItem value="C">C</ToggleGroupItem>
              </ToggleGroup>
            )}
          />
          <FieldError errors={[errors.priority]} />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <Controller
            control={control}
            name="tentative"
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
          Race still to be chosen: the date only places the phases of the season
        </label>
        <Field className="sm:col-span-2" data-invalid={!!errors.referenceActivityId}>
          <FieldLabel htmlFor="goal-reference">Measured against</FieldLabel>
          <Controller
            control={control}
            name="referenceActivityId"
            render={({ field }) => (
              <Select value={field.value || "auto"} onValueChange={(v) => field.onChange(v === "auto" ? "" : v)}>
                <SelectTrigger
                  id="goal-reference"
                  ref={field.ref}
                  onBlur={field.onBlur}
                  className={cn("w-full", isPlaceholderData && "opacity-60")}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Automatic: the earlier edition, else your best similar race</SelectItem>
                  {referenceChoices.map((a) => (
                    <SelectItem key={a.id} value={String(a.id)}>
                      {formatDate(a.startLocal)} · {a.name ?? a.typeKey} · {formatDuration(a.durationS)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          {referencesError && referenceChoices.length === 0 && (
            <p className="text-xs text-destructive">Could not load your races: {errorToast(referencesError).message}</p>
          )}
          <FieldError errors={[errors.referenceActivityId]} />
        </Field>
        <Field className="sm:col-span-2" data-invalid={!!errors.notes}>
          <FieldLabel htmlFor="goal-notes">Notes</FieldLabel>
          <Textarea id="goal-notes" rows={2} maxLength={2000} aria-invalid={!!errors.notes} {...register("notes")} />
          <FieldError errors={[errors.notes]} />
        </Field>
      </div>
      <DialogFooter>
        {goal && (
          <Button
            type="button"
            variant="ghost"
            className="mr-auto text-destructive"
            disabled={remove.isPending}
            onClick={() => remove.mutate(undefined, { onSuccess: done })}
          >
            Delete
          </Button>
        )}
        <Button type="submit" disabled={!isValid || save.isPending}>
          {goal ? "Save" : "Add goal"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function GoalDialog({ goal, trigger }: { goal?: Goal; trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{goal ? "Edit goal" : "Add a goal"}</DialogTitle>
          <DialogDescription>An event you train for. Plans can be built toward it.</DialogDescription>
        </DialogHeader>
        <GoalForm goal={goal} done={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
