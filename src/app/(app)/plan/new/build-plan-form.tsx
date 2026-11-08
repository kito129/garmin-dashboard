"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { Plus, Sparkles, Trash2, Wand2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAiStatus } from "@/hooks/use-data";
import { useRefreshPlanning } from "@/hooks/use-planning";
import { fetchJson } from "@/lib/api";
import { addDays, daysBetween, todayLocal } from "@/lib/dates";
import { periodStart } from "@/lib/metrics/load";
import { SPORT_LABELS, SPORTS, type Sport } from "@/lib/metrics/sport";
import { formatMinutes } from "@/lib/metrics/units";
import type { PlanningOverview } from "@/lib/queries/planning";
import type { Plan } from "@/lib/queries/plans";
import { buildInput } from "@/lib/training/build-schemas";
import { MODEL_DESCRIPTION, MODEL_LABEL, MODELS } from "@/lib/training/plan-params";
import { type FixedSession, type PlanInputs, WEEKDAYS } from "@/lib/training/plan-schemas";
import { PHASE_LABEL, type PlanSkeleton } from "@/lib/training/skeleton";

const SUPPORT_SPORTS: Sport[] = ["cycling", "swimming", "hiking", "running"];
const nextMonday = () => addDays(periodStart(todayLocal(), "week"), 7);

function NumberField({
  id,
  label,
  value,
  onChange,
  min = 0,
  max,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(Math.max(min, Math.min(max ?? 1e6, Math.round(Number(e.target.value) || 0))))}
      />
    </div>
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

// Races within this many days (about 14 months) are in a season by default.
const SEASON_DAYS = 430;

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

export function BuildPlanForm({ data, goalId }: { data: PlanningOverview; goalId: number | null }) {
  const router = useRouter();
  const refresh = useRefreshPlanning();
  const { data: ai } = useAiStatus();
  const { data: suggested } = useQuery({
    queryKey: ["plan-suggest"],
    queryFn: () => fetchJson<PlanInputs>("/api/plans/suggest"),
  });
  const goals = data.goals.filter((g) => g.eventDate > todayLocal());
  const initialGoal = goals.find((g) => g.id === goalId) ?? goals[0] ?? null;
  const [plan, setPlan] = useState(() => ({
    name: initialGoal ? `Toward ${initialGoal.name}` : "Base fitness",
    goalId: initialGoal ? String(initialGoal.id) : "none",
    startDate: nextMonday(),
    endDate: initialGoal?.eventDate ?? addDays(nextMonday(), 8 * 7 - 1),
    activate: !data.active,
  }));
  // A season plans the whole year: every race ahead (within about 14 months) sets the phases, and the
  // next one is always the one the weeks work toward.
  const [seasonOn, setSeasonOn] = useState(goals.filter((g) => g.priority !== "C").length > 1);
  const [seasonChoice, setSeasonChoice] = useState<number[] | null>(null);
  // C races are training sessions: they set no phases, so a season leaves them out.
  const seasonCandidates = goals.filter((g) => g.priority !== "C");
  const seasonIds =
    seasonChoice ??
    seasonCandidates.filter((g) => daysBetween(todayLocal(), g.eventDate) <= SEASON_DAYS).map((g) => g.id);
  const [answers, setAnswers] = useState<PlanInputs | null>(null);
  const inputs = answers ?? suggested ?? null;
  const setInputs = (patch: Partial<PlanInputs>) => inputs && setAnswers({ ...inputs, ...patch });

  const season = seasonOn && seasonIds.length > 0;
  const chosenRaces = season
    ? goals.filter((g) => seasonIds.includes(g.id)).sort((a, b) => a.eventDate.localeCompare(b.eventDate))
    : [];
  const nextRace = chosenRaces[0] ?? null;
  const payload = inputs && {
    name: plan.name,
    goalId: nextRace ? nextRace.id : plan.goalId === "none" ? null : Number(plan.goalId),
    startDate: plan.startDate,
    // A season ends where its last race does, whatever the end date field held.
    endDate: season
      ? chosenRaces.at(-1)!.eventDate > plan.startDate
        ? chosenRaces.at(-1)!.eventDate
        : plan.startDate
      : plan.endDate,
    inputs: season ? { ...inputs, goalIds: seasonIds } : { ...inputs, goalIds: undefined },
  };
  const parsed = payload ? buildInput.safeParse(payload) : null;

  const preview = useMutation({
    mutationFn: () =>
      fetchJson<{ skeleton: PlanSkeleton }>("/api/plans/preview", { method: "POST", body: JSON.stringify(payload) }),
    onError: (e) => toast.error(e.message),
  });
  const create = useMutation({
    mutationFn: (mode: "template" | "ai") =>
      fetchJson<Plan & { warning?: string }>("/api/plans/build", {
        method: "POST",
        body: JSON.stringify({ ...payload, mode, activate: plan.activate }),
      }),
    onSuccess: (created) => {
      refresh();
      if (created.warning) toast.warning(`The plan was created, but the AI coach could not start: ${created.warning}`);
      router.push(`/plan?plan=${created.id}`);
    },
    onError: (e) => toast.error(e.message),
  });

  const chooseGoal = (value: string) => {
    const goal = goals.find((g) => String(g.id) === value);
    setPlan((p) => ({
      ...p,
      goalId: value,
      ...(goal ? { endDate: goal.eventDate, name: `Toward ${goal.name}` } : { name: "Base fitness" }),
    }));
    preview.reset();
  };
  const setFixed = (i: number, patch: Partial<FixedSession>) =>
    inputs && setInputs({ fixed: inputs.fixed.map((f, k) => (k === i ? { ...f, ...patch } : f)) });
  const setPreferences = (patch: Partial<NonNullable<PlanInputs["preferences"]>>) =>
    inputs &&
    setInputs({
      preferences: {
        qualityDays: [],
        qualityPlace: null,
        supportDays: {},
        supportPlace: {},
        ...inputs.preferences,
        ...patch,
      },
    });
  const supportOf = (sport: Sport) => inputs?.support.find((s) => s.sport === sport);
  const toggleSupport = (sport: Sport, on: boolean) =>
    inputs &&
    setInputs({
      support: on
        ? [...inputs.support, { sport, sessionsPerWeek: 1 }]
        : inputs.support.filter((s) => s.sport !== sport),
    });

  if (!inputs) return <p className="text-sm text-muted-foreground">Reading your recent training…</p>;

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
        <CardContent className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="b-name">Name</Label>
              <Input
                id="b-name"
                maxLength={80}
                value={plan.name}
                onChange={(e) => setPlan((p) => ({ ...p, name: e.target.value }))}
              />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label>Goal</Label>
              <Select value={plan.goalId} onValueChange={chooseGoal}>
                <SelectTrigger className="w-full">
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
            </div>
            {seasonCandidates.length > 1 && (
              <div className="grid gap-2 sm:col-span-2">
                <label className="flex items-center gap-2 text-sm">
                  <Switch size="sm" checked={seasonOn} onCheckedChange={(on) => (setSeasonOn(on), preview.reset())} />
                  Plan the whole season: every race sets the phases and the next one is always the one that counts
                </label>
                {seasonOn && (
                  <div className="flex flex-wrap gap-x-4 gap-y-1 pl-9 text-sm">
                    {seasonCandidates.map((g) => (
                      <label key={g.id} className="flex items-center gap-2">
                        <Checkbox
                          checked={seasonIds.includes(g.id)}
                          onCheckedChange={(on) => (
                            setSeasonChoice(on === true ? [...seasonIds, g.id] : seasonIds.filter((id) => id !== g.id)),
                            preview.reset()
                          )}
                        />
                        {g.name} · {g.eventDate} · {g.priority}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="b-start">Starts</Label>
              <Input
                id="b-start"
                type="date"
                value={plan.startDate}
                onChange={(e) => setPlan((p) => ({ ...p, startDate: e.target.value }))}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="b-end">Ends</Label>
              {season ? (
                <p className="flex h-9 items-center text-sm text-muted-foreground">Two weeks after the last race</p>
              ) : (
                <Input
                  id="b-end"
                  type="date"
                  value={plan.endDate}
                  onChange={(e) => setPlan((p) => ({ ...p, endDate: e.target.value }))}
                />
              )}
            </div>
          </div>

          <div className="grid gap-2">
            <Label>Time you have each day (minutes, 0 = not available)</Label>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
              {WEEKDAYS.map((day, i) => (
                <NumberField
                  key={day}
                  id={`b-day-${i}`}
                  label={day}
                  value={inputs.availability[i]}
                  max={600}
                  onChange={(n) => setInputs({ availability: inputs.availability.map((v, k) => (k === i ? n : v)) })}
                />
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label>Long session on</Label>
              <Select value={String(inputs.longDay)} onValueChange={(v) => setInputs({ longDay: Number(v) })}>
                <SelectTrigger className="w-full">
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
            </div>
            <NumberField
              id="b-strength"
              label="Strength / week"
              value={inputs.strength}
              max={3}
              onChange={(n) => setInputs({ strength: n })}
            />
            <NumberField
              id="b-mobility"
              label="Mobility / week"
              value={inputs.mobility}
              max={5}
              onChange={(n) => setInputs({ mobility: n })}
            />
          </div>

          <div className="grid gap-2">
            <Label>Other sports to keep</Label>
            <div className="flex flex-wrap gap-4">
              {SUPPORT_SPORTS.map((sport) => {
                const s = supportOf(sport);
                return (
                  <div key={sport} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      id={`b-sup-${sport}`}
                      checked={Boolean(s)}
                      onCheckedChange={(on) => toggleSupport(sport, on === true)}
                    />
                    <Label htmlFor={`b-sup-${sport}`}>{SPORT_LABELS[sport]}</Label>
                    {s && (
                      <Input
                        type="number"
                        min={1}
                        max={7}
                        className="h-7 w-14"
                        aria-label={`${SPORT_LABELS[sport]} sessions a week`}
                        value={s.sessionsPerWeek}
                        onChange={(e) =>
                          setInputs({
                            support: inputs.support.map((x) =>
                              x.sport === sport
                                ? { ...x, sessionsPerWeek: Math.max(1, Math.min(7, Number(e.target.value) || 1)) }
                                : x,
                            ),
                          })
                        }
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label>Training model</Label>
            <Select
              value={inputs.model ?? "classic"}
              onValueChange={(model) => setInputs({ model: model as PlanInputs["model"] })}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Automatic: per race, and return to running first while injured</SelectItem>
                {MODELS.map((m) => (
                  <SelectItem key={m} value={m}>
                    {MODEL_LABEL[m]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {inputs.model && inputs.model !== "auto"
                ? MODEL_DESCRIPTION[inputs.model]
                : "Vertical for mountain races, pyramidal for road races, classic otherwise; return to running while an injury is not resolved."}
            </p>
          </div>

          <div className="grid gap-2">
            <Label>Where sessions go</Label>
            <p className="text-xs text-muted-foreground">
              From your last 16 weeks. The plan puts each kind of session on these days when they are free; change or
              clear them.
            </p>
            <DaysRow
              label="Hard sessions"
              days={inputs.preferences?.qualityDays ?? []}
              onChange={(qualityDays) => setPreferences({ qualityDays })}
              extra={
                <Input
                  className="h-7 w-44"
                  placeholder="place, e.g. the track"
                  aria-label="Place of the hard sessions"
                  value={inputs.preferences?.qualityPlace ?? ""}
                  onChange={(e) => setPreferences({ qualityPlace: e.target.value || null })}
                />
              }
            />
            {inputs.support.map((s) => (
              <DaysRow
                key={s.sport}
                label={SPORT_LABELS[s.sport]}
                days={inputs.preferences?.supportDays[s.sport] ?? []}
                onChange={(days) =>
                  setPreferences({ supportDays: { ...inputs.preferences?.supportDays, [s.sport]: days } })
                }
              />
            ))}
          </div>

          <div className="grid gap-2">
            <Label>Fixed commitments (the plan works around them)</Label>
            {inputs.fixed.map((f, i) => (
              <div key={i} className="grid grid-cols-[5rem_1fr_6rem_5rem_auto] items-center gap-2">
                <Select value={String(f.day)} onValueChange={(v) => setFixed(i, { day: Number(v) })}>
                  <SelectTrigger className="w-full" aria-label="Day">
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
                <Input
                  aria-label="Title"
                  maxLength={60}
                  value={f.title}
                  onChange={(e) => setFixed(i, { title: e.target.value })}
                />
                <Select value={f.sport} onValueChange={(v) => setFixed(i, { sport: v as Sport })}>
                  <SelectTrigger className="w-full" aria-label="Sport">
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
                <Input
                  aria-label="Minutes"
                  type="number"
                  min={10}
                  max={300}
                  value={f.minutes}
                  onChange={(e) => setFixed(i, { minutes: Math.max(10, Math.min(300, Number(e.target.value) || 10)) })}
                />
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-8"
                  aria-label="Remove"
                  onClick={() => setInputs({ fixed: inputs.fixed.filter((_, k) => k !== i) })}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            <Button
              size="sm"
              variant="outline"
              className="w-fit"
              disabled={inputs.fixed.length >= 10}
              onClick={() =>
                setInputs({
                  fixed: [
                    ...inputs.fixed,
                    { day: 1, sport: "racket", kind: "match", title: "Padel", minutes: 90, intensity: "high" },
                  ],
                })
              }
            >
              <Plus />
              Add a commitment
            </Button>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="b-notes">Notes for the AI coach (optional)</Label>
            <Textarea
              id="b-notes"
              rows={2}
              maxLength={400}
              placeholder="e.g. Achilles feels tight after hills; I prefer running in the morning"
              value={inputs.constraints}
              onChange={(e) => setInputs({ constraints: e.target.value })}
            />
          </div>

          <label className="flex items-center gap-2 text-sm">
            <Switch
              size="sm"
              checked={plan.activate}
              onCheckedChange={(activate) => setPlan((p) => ({ ...p, activate }))}
            />
            Make it the active plan{data.active ? ` (archives “${data.active.name}”)` : ""}
          </label>
          {parsed && !parsed.success && <p className="text-sm text-destructive">{parsed.error.issues[0]?.message}</p>}

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={!parsed?.success || preview.isPending} onClick={() => preview.mutate()}>
              Preview the weeks
            </Button>
            <Button disabled={!parsed?.success || create.isPending} onClick={() => create.mutate("template")}>
              <Wand2 />
              Create from templates
            </Button>
            <Button
              variant="outline"
              disabled={!parsed?.success || create.isPending || !ai?.features.feedback}
              onClick={() => create.mutate("ai")}
            >
              <Sparkles />
              Create with the AI coach
            </Button>
          </div>
        </CardContent>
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
