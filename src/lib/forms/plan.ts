import { z } from "zod";
import { buildInput } from "../contract/build";
import type { Goal, PlanInputs } from "../contract/plans";
import { daysBetween } from "../dates";

// Races within this many days (about 14 months) are in a season by default.
export const SEASON_DAYS = 430;

type SeasonGoal = Pick<Goal, "id" | "eventDate" | "priority">;

// The build form's fields. No rules here: Zod skips the refine below while any field has an issue,
// so every rule comes from the contract. The answers keep the contract's names and nesting.
const formShape = z.object({
  name: z.string(),
  goalId: z.number().nullable(),
  startDate: z.string(),
  endDate: z.string(),
  activate: z.boolean(),
  seasonOn: z.boolean(),
  seasonChoice: z.array(z.number()).nullable(), // null = the default races
  inputs: z.custom<PlanInputs>(),
});
export type BuildPlanFormValues = z.infer<typeof formShape>;

// A season plans the whole year: every race ahead (within about 14 months) sets the phases, and the
// next one is always the one the weeks work toward. C races are training sessions: they set no
// phases, so a season leaves them out. `goals` are the races still ahead.
export function seasonOf<G extends SeasonGoal>(
  f: Pick<BuildPlanFormValues, "seasonOn" | "seasonChoice">,
  goals: G[],
  today: string,
) {
  const candidates = goals.filter((g) => g.priority !== "C");
  const ids =
    f.seasonChoice ?? candidates.filter((g) => daysBetween(today, g.eventDate) <= SEASON_DAYS).map((g) => g.id);
  const on = f.seasonOn && ids.length > 0;
  const races = on
    ? goals.filter((g) => ids.includes(g.id)).sort((a, b) => a.eventDate.localeCompare(b.eventDate))
    : [];
  return { candidates, ids, on, races };
}

function toContract(f: BuildPlanFormValues, goals: SeasonGoal[], today: string): z.input<typeof buildInput> {
  const season = seasonOf(f, goals, today);
  const last = season.races.at(-1);
  return {
    name: f.name,
    goalId: season.races[0]?.id ?? f.goalId,
    startDate: f.startDate,
    // A season ends where its last race does, whatever the end date field held.
    endDate: last ? (last.eventDate > f.startDate ? last.eventDate : f.startDate) : f.endDate,
    inputs: { ...f.inputs, goalIds: season.on ? season.ids : undefined },
  };
}

// Contract paths that have no field of their own in the form.
const PATHS: Record<string, "root"> = { "inputs.goalIds": "root" };

// The form path for a contract path: the longest prefix PATHS knows, else the same path when it
// starts with a form field (inputs.* keeps its nesting), else the form as a whole.
export function mapPath(path: PropertyKey[]): PropertyKey[] {
  for (let i = path.length; i > 0; i--) {
    const field = PATHS[path.slice(0, i).join(".")];
    if (field) return [field];
  }
  const head = path[0];
  if (typeof head === "string" && head in formShape.shape) return path;
  return ["root"];
}

// The plan to preview or build, and whether to make it the active plan (which buildInput leaves out).
export const makeBuildPlanForm = (goals: SeasonGoal[], today: string) =>
  formShape
    .superRefine((f, ctx) => {
      const r = buildInput.safeParse(toContract(f, goals, today));
      if (!r.success)
        for (const issue of r.error.issues)
          ctx.addIssue({ code: "custom", message: issue.message, path: mapPath(issue.path) });
    })
    // The refine above has already checked that this parses; the server parses it again, so it goes as built.
    .transform((f) => ({ payload: toContract(f, goals, today), activate: f.activate }));
