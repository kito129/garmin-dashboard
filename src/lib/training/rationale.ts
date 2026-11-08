import { MODEL_LABEL, type ModelId } from "./plan-params";
import type { Phase } from "./skeleton";
import type { DraftWorkout } from "./validate";

// Why a planned session is there: its purpose in plain words and the numbers it was decided from
// (phase, race, training model, form, injury limits). Templates write it; the AI can give its own
// reason, which is kept as the text.

export type WorkoutRationale = {
  purpose: string;
  // The numbers behind it, by name: shown as they are.
  metrics: Record<string, string | number>;
  // The AI's or the reviewer's own words, when they gave a reason.
  text?: string;
  by: "template" | "ai" | "review";
};

// What a week knows when its sessions are written.
export type RationaleBase = {
  phase: Phase;
  week: { index: number; of: number };
  race: { name: string; weeksTo: number } | null;
  model: ModelId;
  lowShare: number;
  load: { ctl: number; tsb: number; ratio: number | null } | null;
  hrvStatus: string | null;
  // "left knee: iliotibial band syndrome" while an injury is not resolved.
  injury: string | null;
  runCapMin: number | null;
  longTargetMin: number | null;
  longClimbM: number | null;
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

function purposeOf(d: DraftWorkout, b: RationaleBase): string {
  const race = b.race?.name;
  if (d.kind === "race") return `Race day${race ? `: ${race}` : ""}.`;
  if (d.fixed) return "A fixed commitment the week is planned around.";
  switch (d.sport) {
    case "strength":
      if (b.injury && /knee/i.test(b.injury))
        return `Strength for the injured ${b.injury.split(":")[0]}: hip abductors, glutes and slow single-leg work, which protect the knee on descents.`;
      return b.injury
        ? `Strength while the ${b.injury.split(":")[0]} recovers: slow, controlled and pain-free.`
        : "Strength for running economy and to protect tendons and knees.";
    case "mindbody":
      return "Mobility on an easy day: range of motion for the hips and calves, and recovery.";
    case "swimming":
      return "Aerobic time without impact, on a pool day.";
    case "hiking":
      return "Long aerobic time on the mountain, with climbing and descending at low intensity.";
    case "cycling":
      return "Aerobic time without impact.";
    case "racket":
      return "Padel: counts toward the week's load.";
  }
  switch (d.kind) {
    case "long":
      return `The long run builds the endurance${race ? ` for ${race}` : ""}${b.longClimbM ? `, with about ${b.longClimbM} m of climbing` : ""}.`;
    case "easy":
      return `Easy volume in zones 1-2: the ${b.model === "classic" ? "plan" : MODEL_LABEL[b.model].toLowerCase() + " model"} keeps ${pct(b.lowShare)} of the time easy.`;
    case "recovery":
      return "A short easy run to recover from the days before.";
    case "hills":
      return "Hill repeats: strength and power for climbs, with less impact than flat speed work.";
    case "threshold":
      return "Threshold work raises the pace you can hold for an hour, the pace of a half marathon.";
    case "intervals":
    case "reps":
      return "Hard intervals for VO2 max and speed, with full recoveries.";
    case "tempo":
    case "progression":
      return "A steady effort at tempo, to get used to race effort.";
    default:
      return `A ${d.kind} session for the ${b.phase} phase.`;
  }
}

export function workoutRationale(d: DraftWorkout, b: RationaleBase): WorkoutRationale {
  const metrics: Record<string, string | number> = {
    phase: b.phase,
    week: `${b.week.index} of ${b.week.of}`,
    model: MODEL_LABEL[b.model],
  };
  if (b.race) {
    metrics.race = b.race.name;
    metrics["weeks to race"] = b.race.weeksTo;
  }
  if (b.load) {
    metrics.fitness = Math.round(b.load.ctl);
    metrics.form = Math.round(b.load.tsb);
    if (b.load.ratio !== null) metrics["load ratio"] = Math.round(b.load.ratio * 100) / 100;
  }
  if (b.hrvStatus) metrics.HRV = b.hrvStatus.toLowerCase();
  if (d.sport === "running" && d.kind === "long" && b.longTargetMin)
    metrics["long run target"] = `${b.longTargetMin} min`;
  if (d.sport === "running" && b.longClimbM && d.kind === "long") metrics.climbing = `${b.longClimbM} m`;
  if (b.injury) metrics.injury = b.injury;
  if (b.runCapMin && d.sport === "running") metrics["run cap"] = `${b.runCapMin} min`;
  return {
    purpose: purposeOf(d, b),
    metrics,
    ...(d.why ? { text: d.why, by: "ai" as const } : { by: "template" as const }),
  };
}
