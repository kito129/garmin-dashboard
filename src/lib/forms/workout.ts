import { z } from "zod";
import { workoutInput, type PlannedWorkout } from "../contract/plans";
import { SPORT_LABELS, SPORTS, type Sport } from "../metrics/sport";
import { KIND_LABELS, SPEC_ZONES, type WorkoutSpec } from "../training/workout";

export const STRUCTURED: Sport[] = ["running", "cycling", "swimming"];

// The workout dialog's fields, all as typed. No rules here: Zod skips the refine below while any
// field has an issue, so every rule comes from the contract.
const formShape = z.object({
  date: z.string(),
  sport: z.enum(SPORTS),
  kind: z.string(),
  title: z.string(),
  minutes: z.string(),
  distanceKm: z.string(),
  intensity: z.enum(["low", "moderate", "high"]),
  fixed: z.boolean(),
  description: z.string(),
  structured: z.boolean(),
  reps: z.string(),
  workBy: z.enum(["min", "km"]),
  workValue: z.string(),
  zone: z.enum(SPEC_ZONES),
  recMin: z.string(),
  activityId: z.string(), // "" = automatic matching
});
export type Form = z.infer<typeof formShape>;

export function initialForm(workout: PlannedWorkout | undefined, date: string): Form {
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

export const defaultTitle = (sport: Sport, kind: string) =>
  sport === "running"
    ? `${KIND_LABELS[kind] ?? kind} run`
    : sport === "cycling"
      ? `${KIND_LABELS[kind] ?? kind} ride`
      : (KIND_LABELS[kind] ?? SPORT_LABELS[sport]);

export type SpecFields = Pick<
  Form,
  "sport" | "kind" | "minutes" | "structured" | "reps" | "workBy" | "workValue" | "zone" | "recMin"
>;

// The spec as typed. Repeats below 1 and a main set of no length are dropped rather than refused;
// the rest, such as under 5 minutes, is left for specSchema to report.
export function specOf(f: SpecFields): WorkoutSpec {
  const min = Math.round(Number(f.minutes));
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

// Editing a skipped workout must keep it skipped, and workoutInput would default status to planned.
const target = workoutInput.omit({ status: true });

function toContract(f: Form): z.input<typeof target> {
  const spec = specOf(f);
  return {
    date: f.date,
    sport: f.sport,
    kind: f.kind,
    title: f.title.trim() || defaultTitle(f.sport, f.kind),
    description: f.description.trim() || null,
    spec,
    durationS: spec.min * 60,
    distanceM: f.distanceKm ? Number(f.distanceKm) * 1000 : null,
    intensity: f.intensity,
    fixed: f.fixed,
    activityId: f.activityId ? Number(f.activityId) : null,
  };
}

// Where each contract rule shows in the form.
const PATHS: Record<string, keyof Form> = {
  "spec.min": "minutes",
  durationS: "minutes",
  "spec.work.reps": "reps",
  "spec.work.min": "workValue",
  "spec.work.km": "workValue",
  "spec.work.recMin": "recMin",
  distanceM: "distanceKm",
  title: "title",
};

// The form field for a contract path: the longest prefix PATHS knows, else the field of the same name,
// else the form as a whole.
export function mapPath(path: PropertyKey[]): string[] {
  for (let i = path.length; i > 0; i--) {
    const field = PATHS[path.slice(0, i).join(".")];
    if (field) return [field];
  }
  // A contract field with the same name as a form field shows on that field.
  const head = path[0];
  if (typeof head === "string" && head in formShape.shape) return [head];
  return ["root"];
}

export const workoutForm = formShape
  .superRefine((f, ctx) => {
    const r = target.safeParse(toContract(f));
    if (!r.success)
      for (const issue of r.error.issues)
        ctx.addIssue({ code: "custom", message: issue.message, path: mapPath(issue.path) });
  })
  // The refine above has already checked that this parses.
  .transform((f) => target.parse(toContract(f)));
