"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Sparkles, Trash2, Wand2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Controller, useFieldArray, useForm, useWatch, type UseFormRegisterReturn } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAiStatus } from "@/hooks/use-ai";
import { useBuildPlan, usePlanSuggestion, usePreviewPlan } from "@/hooks/use-plans";
import { addDays, todayLocal } from "@/lib/dates";
import { periodStart } from "@/lib/metrics/load";
import { SPORT_LABELS, SPORTS, type Sport } from "@/lib/metrics/sport";
import { formatMinutes } from "@/lib/metrics/units";
import type { PlanningOverview } from "@/lib/contract/plans";
import { makeBuildPlanForm, seasonOf, type BuildPlanFormValues } from "@/lib/forms/plan";
import { MODEL_DESCRIPTION, MODEL_LABEL, MODELS } from "@/lib/training/plan-params";
import { type Plan, type PlanInputs, WEEKDAYS } from "@/lib/contract/plans";
import { PHASE_LABEL, type PlanSkeleton } from "@/lib/training/skeleton";

const SUPPORT_SPORTS: Sport[] = ["cycling", "swimming", "hiking", "running"];
const nextMonday = () => addDays(periodStart(todayLocal(), "week"), 7);
const NO_PREFERENCES: NonNullable<PlanInputs["preferences"]> = {
  qualityDays: [],
  qualityPlace: null,
  supportDays: {},
  supportPlace: {},
};

function NumberField({
  id,
  label,
  min = 0,
  max,
  error,
  field,
}: {
  id: string;
  label: string;
  min?: number;
  max?: number;
  error?: { message?: string };
  field: UseFormRegisterReturn;
}) {
  return (
    <Field className="gap-1.5" data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} type="number" inputMode="numeric" min={min} max={max} aria-invalid={!!error} {...field} />
      <FieldError errors={[error]} />
    </Field>
  );
}

function SkeletonPreview({ skeleton }: { skeleton: PlanSkeleton }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted-foreground">
        {skeleton.weeks.length} weeks
        {skeleton.trail ? " · planned as a trail race: hills and heart-rate targets, climbing in the long runs" : ""}.
      </p>
      {skeleton.warnings.map((w) => (
        <p key={w} className="text-sm text-destructive">
          {w}
        </p>
      ))}
      <div className="max-h-80 overflow-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Week</TableHead>
              <TableHead>Phase</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">
                {skeleton.goalSport ? SPORT_LABELS[skeleton.goalSport] : "Main"}
              </TableHead>
              <TableHead className="text-right">Long</TableHead>
              <TableHead className="text-right">Quality</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {skeleton.weeks.map((w) => (
              <TableRow key={w.weekStart}>
                <TableCell className="whitespace-nowrap">
                  {w.index} · {w.weekStart.slice(5)}
                </TableCell>
                <TableCell>
                  {PHASE_LABEL[w.phase]}
                  {w.cutback && <span className="text-muted-foreground"> · easier</span>}
                  {w.raceWeek && <Badge className="ml-1">race</Badge>}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatMinutes(w.targets.totalMin * 60)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMinutes(w.targets.goalMin * 60)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {w.targets.longMin ? formatMinutes(w.targets.longMin * 60) : "–"}
                  {w.targets.longClimbM ? (
                    <span className="text-muted-foreground"> +{w.targets.longClimbM} m</span>
                  ) : null}
                </TableCell>
                <TableCell className="text-right tabular-nums">{w.targets.quality}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

// Weekday chips: the days a kind of session usually happens on.
function DaysRow({
  label,
  days,
  onChange,
  extra,
}: {
  label: string;
  days: number[];
  onChange: (days: number[]) => void;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <span className="w-28 shrink-0">{label}</span>
      <ToggleGroup
        type="multiple"
        variant="outline"
        size="sm"
        value={days.map(String)}
        onValueChange={(v) => onChange(v.map(Number).sort((a, b) => a - b))}
        aria-label={`${label}: usual days`}
      >
        {WEEKDAYS.map((day, i) => (
          <ToggleGroupItem key={day} value={String(i)} aria-label={day}>
            {day}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {extra}
    </div>
  );
}

// The answers start from the plan suggestion, so the form mounts once it has arrived.
export function BuildPlanForm({ data, goalId }: { data: PlanningOverview; goalId: number | null }) {
  const { data: suggested } = usePlanSuggestion();
  if (!suggested) return <p className="text-sm text-muted-foreground">Reading your recent training…</p>;
  return <BuildPlanFields data={data} goalId={goalId} suggested={suggested} />;
}

function BuildPlanFields({
  data,
  goalId,
  suggested,
}: {
  data: PlanningOverview;
  goalId: number | null;
  suggested: PlanInputs;
}) {
  const router = useRouter();
  const { data: ai } = useAiStatus();
  const today = todayLocal();
  const goals = data.goals.filter((g) => g.eventDate > today);
  const initialGoal = goals.find((g) => g.id === goalId) ?? goals[0] ?? null;
  const buildPlanForm = makeBuildPlanForm(goals, today);
  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isValid },
  } = useForm<BuildPlanFormValues, unknown, z.output<typeof buildPlanForm>>({
    resolver: zodResolver(buildPlanForm),
    mode: "onTouched",
    defaultValues: {
      name: initialGoal ? `Toward ${initialGoal.name}` : "Base fitness",
      goalId: initialGoal?.id ?? null,
      startDate: nextMonday(),
      endDate: initialGoal?.eventDate ?? addDays(nextMonday(), 8 * 7 - 1),
      activate: !data.active,
      seasonOn: goals.filter((g) => g.priority !== "C").length > 1,
      seasonChoice: null,
      inputs: { ...suggested, preferences: suggested.preferences ?? NO_PREFERENCES },
    },
  });
  const fixed = useFieldArray({ control, name: "inputs.fixed" });
  const support = useFieldArray({ control, name: "inputs.support" });
  const [seasonOn, seasonChoice, model] = useWatch({ control, name: ["seasonOn", "seasonChoice", "inputs.model"] });
  const season = seasonOf({ seasonOn, seasonChoice }, goals, today);

  const preview = usePreviewPlan();
  const create = useBuildPlan();

  const onBuilt = (created: Plan & { warning?: string }) => {
    if (created.warning) toast.warning(`The plan was created, but the AI coach could not start: ${created.warning}`);
    router.push(`/plan?plan=${created.id}`);
  };
  const build = (mode: "template" | "ai") =>
    handleSubmit(({ payload, activate }) => create.mutate({ ...payload, mode, activate }, { onSuccess: onBuilt }));

  const chooseGoal = (value: string) => {
    const goal = goals.find((g) => String(g.id) === value);
    if (goal) setValue("endDate", goal.eventDate, { shouldValidate: true });
    setValue("name", goal ? `Toward ${goal.name}` : "Base fitness", { shouldValidate: true });
    preview.reset();
  };

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Build a plan</CardTitle>
          <CardDescription>
            Answers are pre-filled from your last eight weeks. The plan builds on your current fitness and ramps up at
            most 10% a week.
          </CardDescription>
        </CardHeader>
        <form className="contents" noValidate onSubmit={handleSubmit(({ payload }) => preview.mutate(payload))}>
          <CardContent className="grid gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field className="gap-1.5 sm:col-span-2" data-invalid={!!errors.name}>
                <FieldLabel htmlFor="b-name">Name</FieldLabel>
                <Input id="b-name" maxLength={80} aria-invalid={!!errors.name} {...register("name")} />
                <FieldError errors={[errors.name]} />
              </Field>
              <Field className="gap-1.5 sm:col-span-2" data-invalid={!!errors.goalId}>
                <FieldLabel htmlFor="b-goal">Goal</FieldLabel>
                <Controller
                  control={control}
                  name="goalId"
                  render={({ field }) => (
                    <Select
                      value={field.value == null ? "none" : String(field.value)}
                      onValueChange={(value) => {
                        field.onChange(value === "none" ? null : Number(value));
                        chooseGoal(value);
                      }}
                    >
                      <SelectTrigger id="b-goal" ref={field.ref} onBlur={field.onBlur} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No event: general fitness</SelectItem>
                        {goals.map((g) => (
                          <SelectItem key={g.id} value={String(g.id)}>
                            {g.name} · {g.eventDate}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldError errors={[errors.goalId]} />
              </Field>
              {season.candidates.length > 1 && (
                <div className="grid gap-2 sm:col-span-2">
                  <Controller
                    control={control}
                    name="seasonOn"
                    render={({ field }) => (
                      <label className="flex items-center gap-2 text-sm">
                        <Switch
                          size="sm"
                          ref={field.ref}
                          checked={field.value}
                          onBlur={field.onBlur}
                          onCheckedChange={(on) => (field.onChange(on), preview.reset())}
                        />
                        Plan the whole season: every race sets the phases and the next one is always the one that counts
                      </label>
                    )}
                  />
                  {seasonOn && (
                    <Controller
                      control={control}
                      name="seasonChoice"
                      render={({ field }) => (
                        <div className="flex flex-wrap gap-x-4 gap-y-1 pl-9 text-sm">
                          {season.candidates.map((g, i) => (
                            <label key={g.id} className="flex items-center gap-2">
                              <Checkbox
                                ref={i === 0 ? field.ref : undefined}
                                checked={season.ids.includes(g.id)}
                                onBlur={field.onBlur}
                                onCheckedChange={(on) => (
                                  field.onChange(
                                    on === true ? [...season.ids, g.id] : season.ids.filter((id) => id !== g.id),
                                  ),
                                  preview.reset()
                                )}
                              />
                              {g.name} · {g.eventDate} · {g.priority}
                            </label>
                          ))}
                        </div>
                      )}
                    />
                  )}
                </div>
              )}
              <Field className="gap-1.5" data-invalid={!!errors.startDate}>
                <FieldLabel htmlFor="b-start">Starts</FieldLabel>
                <Input
                  id="b-start"
                  type="date"
                  aria-invalid={!!errors.startDate}
                  {...register("startDate", { deps: ["endDate"] })}
                />
                <FieldError errors={[errors.startDate]} />
              </Field>
              <Field className="gap-1.5" data-invalid={!!errors.endDate}>
                <FieldLabel htmlFor="b-end">Ends</FieldLabel>
                {season.on ? (
                  <p className="flex h-9 items-center text-sm text-muted-foreground">Two weeks after the last race</p>
                ) : (
                  <Input id="b-end" type="date" aria-invalid={!!errors.endDate} {...register("endDate")} />
                )}
                <FieldError errors={[errors.endDate]} />
              </Field>
            </div>

            <div className="grid gap-2">
              <Label>Time you have each day (minutes, 0 = not available)</Label>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                {WEEKDAYS.map((day, i) => (
                  <NumberField
                    key={day}
                    id={`b-day-${i}`}
                    label={day}
                    max={600}
                    error={errors.inputs?.availability?.[i]}
                    field={register(`inputs.availability.${i}`, { valueAsNumber: true })}
                  />
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Field className="gap-1.5" data-invalid={!!errors.inputs?.longDay}>
                <FieldLabel htmlFor="b-long">Long session on</FieldLabel>
                <Controller
                  control={control}
                  name="inputs.longDay"
                  render={({ field }) => (
                    <Select value={String(field.value)} onValueChange={(v) => field.onChange(Number(v))}>
                      <SelectTrigger id="b-long" ref={field.ref} onBlur={field.onBlur} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {WEEKDAYS.map((day, i) => (
                          <SelectItem key={day} value={String(i)}>
                            {day}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldError errors={[errors.inputs?.longDay]} />
              </Field>
              <NumberField
                id="b-strength"
                label="Strength / week"
                max={3}
                error={errors.inputs?.strength}
                field={register("inputs.strength", { valueAsNumber: true })}
              />
              <NumberField
                id="b-mobility"
                label="Mobility / week"
                max={5}
                error={errors.inputs?.mobility}
                field={register("inputs.mobility", { valueAsNumber: true })}
              />
            </div>

            <div className="grid gap-2">
              <Label>Other sports to keep</Label>
              <div className="flex flex-wrap gap-4">
                {SUPPORT_SPORTS.map((sport) => {
                  const i = support.fields.findIndex((s) => s.sport === sport);
                  const error = i >= 0 ? errors.inputs?.support?.[i]?.sessionsPerWeek : undefined;
                  return (
                    <div key={sport} className="flex flex-wrap items-center gap-2 text-sm">
                      <Checkbox
                        id={`b-sup-${sport}`}
                        checked={i >= 0}
                        onCheckedChange={(on) =>
                          on === true ? support.append({ sport, sessionsPerWeek: 1 }) : support.remove(i)
                        }
                      />
                      <Label htmlFor={`b-sup-${sport}`}>{SPORT_LABELS[sport]}</Label>
                      {i >= 0 && (
                        <Input
                          key={support.fields[i].id}
                          type="number"
                          min={1}
                          max={7}
                          className="h-7 w-14"
                          aria-label={`${SPORT_LABELS[sport]} sessions a week`}
                          aria-invalid={!!error}
                          {...register(`inputs.support.${i}.sessionsPerWeek`, { valueAsNumber: true })}
                        />
                      )}
                      {error && <FieldError>{error.message}</FieldError>}
                    </div>
                  );
                })}
              </div>
            </div>

            <Field className="gap-1.5" data-invalid={!!errors.inputs?.model}>
              <FieldLabel htmlFor="b-model">Training model</FieldLabel>
              <Controller
                control={control}
                name="inputs.model"
                render={({ field }) => (
                  <Select value={field.value ?? "classic"} onValueChange={field.onChange}>
                    <SelectTrigger id="b-model" ref={field.ref} onBlur={field.onBlur} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">
                        Automatic: per race, and return to running first while injured
                      </SelectItem>
                      {MODELS.map((m) => (
                        <SelectItem key={m} value={m}>
                          {MODEL_LABEL[m]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
              <p className="text-xs text-muted-foreground">
                {model && model !== "auto"
                  ? MODEL_DESCRIPTION[model]
                  : "Vertical for mountain races, pyramidal for road races, classic otherwise; return to running while an injury is not resolved."}
              </p>
              <FieldError errors={[errors.inputs?.model]} />
            </Field>

            <div className="grid gap-2">
              <Label>Where sessions go</Label>
              <p className="text-xs text-muted-foreground">
                From your last 16 weeks. The plan puts each kind of session on these days when they are free; change or
                clear them.
              </p>
              <Controller
                control={control}
                name="inputs.preferences.qualityDays"
                render={({ field }) => (
                  <DaysRow
                    label="Hard sessions"
                    days={field.value ?? []}
                    onChange={field.onChange}
                    extra={
                      <Controller
                        control={control}
                        name="inputs.preferences.qualityPlace"
                        render={({ field: place }) => (
                          <Input
                            className="h-7 w-44"
                            placeholder="place, e.g. the track"
                            aria-label="Place of the hard sessions"
                            maxLength={60}
                            ref={place.ref}
                            onBlur={place.onBlur}
                            value={place.value ?? ""}
                            onChange={(e) => place.onChange(e.target.value || null)}
                          />
                        )}
                      />
                    }
                  />
                )}
              />
              {support.fields.map((s) => (
                <Controller
                  key={s.id}
                  control={control}
                  name={`inputs.preferences.supportDays.${s.sport}`}
                  render={({ field }) => (
                    <DaysRow label={SPORT_LABELS[s.sport]} days={field.value ?? []} onChange={field.onChange} />
                  )}
                />
              ))}
            </div>

            <div className="grid gap-2">
              <Label>Fixed commitments (the plan works around them)</Label>
              {fixed.fields.map((f, i) => {
                const error = errors.inputs?.fixed?.[i];
                return (
                  <div key={f.id} className="grid gap-1">
                    <div className="grid grid-cols-[5rem_1fr_6rem_5rem_auto] items-center gap-2">
                      <Controller
                        control={control}
                        name={`inputs.fixed.${i}.day`}
                        render={({ field }) => (
                          <Select value={String(field.value)} onValueChange={(v) => field.onChange(Number(v))}>
                            <SelectTrigger ref={field.ref} onBlur={field.onBlur} className="w-full" aria-label="Day">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {WEEKDAYS.map((day, k) => (
                                <SelectItem key={day} value={String(k)}>
                                  {day}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      />
                      <Input
                        aria-label="Title"
                        maxLength={60}
                        aria-invalid={!!error?.title}
                        {...register(`inputs.fixed.${i}.title`)}
                      />
                      <Controller
                        control={control}
                        name={`inputs.fixed.${i}.sport`}
                        render={({ field }) => (
                          <Select value={field.value} onValueChange={field.onChange}>
                            <SelectTrigger ref={field.ref} onBlur={field.onBlur} className="w-full" aria-label="Sport">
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
                      <Input
                        aria-label="Minutes"
                        type="number"
                        min={10}
                        max={300}
                        aria-invalid={!!error?.minutes}
                        {...register(`inputs.fixed.${i}.minutes`, { valueAsNumber: true })}
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-8"
                        aria-label="Remove"
                        onClick={() => fixed.remove(i)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                    <FieldError errors={[error?.day, error?.title, error?.sport, error?.minutes]} />
                  </div>
                );
              })}
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-fit"
                disabled={fixed.fields.length >= 10}
                onClick={() =>
                  fixed.append({
                    day: 1,
                    sport: "racket",
                    kind: "match",
                    title: "Padel",
                    minutes: 90,
                    intensity: "high",
                  })
                }
              >
                <Plus />
                Add a commitment
              </Button>
            </div>

            <Field className="gap-1.5" data-invalid={!!errors.inputs?.constraints}>
              <FieldLabel htmlFor="b-notes">Notes for the AI coach (optional)</FieldLabel>
              <Textarea
                id="b-notes"
                rows={2}
                maxLength={400}
                placeholder="e.g. Achilles feels tight after hills; I prefer running in the morning"
                aria-invalid={!!errors.inputs?.constraints}
                {...register("inputs.constraints")}
              />
              <FieldError errors={[errors.inputs?.constraints]} />
            </Field>

            <Controller
              control={control}
              name="activate"
              render={({ field }) => (
                <label className="flex items-center gap-2 text-sm">
                  <Switch
                    size="sm"
                    ref={field.ref}
                    checked={field.value}
                    onCheckedChange={field.onChange}
                    onBlur={field.onBlur}
                  />
                  Make it the active plan{data.active ? ` (archives “${data.active.name}”)` : ""}
                </label>
              )}
            />
            {errors.root && <FieldError>{errors.root.message}</FieldError>}

            <div className="flex flex-wrap gap-2">
              {/* Preview stays enabled so a click or Enter shows every error, the root one included;
                  the create buttons wait for a valid form. */}
              <Button type="submit" variant="outline" disabled={preview.isPending}>
                Preview the weeks
              </Button>
              <Button type="button" disabled={!isValid || create.isPending} onClick={build("template")}>
                <Wand2 />
                Create from templates
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!isValid || create.isPending || !ai?.features.feedback}
                onClick={build("ai")}
              >
                <Sparkles />
                Create with the AI coach
              </Button>
            </div>
          </CardContent>
        </form>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Weeks</CardTitle>
          <CardDescription>Phases, weekly time and the long session the plan will aim for.</CardDescription>
        </CardHeader>
        <CardContent>
          {preview.data ? (
            <SkeletonPreview skeleton={preview.data.skeleton} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Preview the weeks to see how the plan builds up before creating it.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
