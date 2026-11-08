import { Encoder, type FileIdMesg, Profile, type WorkoutMesg, type WorkoutStepMesg } from "@garmin/fitsdk";
import type { Sport } from "../metrics/sport";
import type { Step, StepTarget, WorkoutStep } from "./workout";

// Planned workouts as FIT workout files, the format Garmin watches import from GARMIN/NewFiles.
// The SDK's encoder only knows the main fields, not sub-fields such as durationTime, so durations
// and targets are written in raw units: milliseconds, centimetres, mm/s, bpm + 100, watts + 1000.

export type ExportableWorkout = {
  id: number;
  date: string;
  sport: Sport;
  title: string;
  durationS: number | null;
  steps: WorkoutStep[] | null;
};

const FIT_SPORT: Partial<Record<Sport, Pick<WorkoutMesg, "sport" | "subSport">>> = {
  running: { sport: "running", subSport: "generic" },
  cycling: { sport: "cycling", subSport: "generic" },
  swimming: { sport: "swimming", subSport: "lapSwimming" },
  hiking: { sport: "hiking", subSport: "generic" },
  strength: { sport: "training", subSport: "strengthTraining" },
  mindbody: { sport: "training", subSport: "flexibilityTraining" },
  other: { sport: "generic", subSport: "generic" },
};

const INTENSITY: Record<Step["kind"], WorkoutStepMesg["intensity"]> = {
  warmup: "warmup",
  work: "active",
  recovery: "recovery",
  rest: "rest",
  cooldown: "cooldown",
  other: "active",
};

// Watches show short ASCII names; accents and symbols such as × become plain letters.
export const asciiName = (text: string, max: number) =>
  text
    .normalize("NFKD")
    .replace(/×/g, "x")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trimEnd() || "Workout";

function target(t: StepTarget | undefined): WorkoutStepMesg {
  if (!t) return { targetType: "open", targetValue: 0 };
  if (t.type === "pace") {
    // Speed range in mm/s; "low" is the slower end.
    return {
      targetType: "speed",
      targetValue: 0,
      customTargetValueLow: Math.round(t.slowMps * 1000),
      customTargetValueHigh: Math.round(t.fastMps * 1000),
    };
  }
  if (t.type === "hr")
    return {
      targetType: "heartRate",
      targetValue: 0,
      customTargetValueLow: t.low + 100,
      customTargetValueHigh: t.high + 100,
    };
  return {
    targetType: "power",
    targetValue: 0,
    customTargetValueLow: t.low + 1000,
    customTargetValueHigh: t.high + 1000,
  };
}

function duration(step: Step): WorkoutStepMesg {
  if (step.duration.type === "time")
    return { durationType: "time", durationValue: Math.round(step.duration.seconds * 1000) };
  if (step.duration.type === "distance")
    return { durationType: "distance", durationValue: Math.round(step.duration.meters * 100) };
  return { durationType: "open", durationValue: 0 };
}

// Flattens repeats: their steps come first, then a step that loops back to the first of them.
export function workoutStepMesgs(steps: WorkoutStep[]): WorkoutStepMesg[] {
  const out: WorkoutStepMesg[] = [];
  const write = (s: Step, inRepeat: boolean) =>
    out.push({
      messageIndex: out.length,
      ...(s.name || s.note ? { wktStepName: asciiName(s.name ?? s.note ?? "", 16) } : {}),
      ...duration(s),
      ...target(s.target),
      intensity: s.kind === "work" && inRepeat ? "interval" : INTENSITY[s.kind],
    });
  for (const s of steps) {
    if (s.kind === "repeat") {
      const first = out.length;
      for (const inner of s.steps) write(inner, true);
      out.push({
        messageIndex: out.length,
        durationType: "repeatUntilStepsCmplt",
        durationValue: first,
        targetValue: s.reps,
      });
    } else write(s, false);
  }
  return out;
}

// `trail`: runs of a trail plan are written as trail runs.
export function encodeWorkout(
  w: ExportableWorkout,
  options: { trail?: boolean; poolLengthM?: number } = {},
): Uint8Array | null {
  const base = FIT_SPORT[w.sport];
  if (!base) return null;
  const fit = w.sport === "running" && options.trail ? { ...base, subSport: "trail" as const } : base;
  const steps: WorkoutStep[] = w.steps?.length
    ? w.steps
    : [{ kind: "work", duration: w.durationS ? { type: "time", seconds: w.durationS } : { type: "open" } }];
  const mesgs = workoutStepMesgs(steps);

  const encoder = new Encoder();
  const fileId: FileIdMesg = {
    type: "workout",
    manufacturer: "development",
    product: 1,
    // Watches tell workout files apart by this combination, so each workout gets its own number.
    serialNumber: 100_000 + w.id,
    timeCreated: new Date(),
  };
  const workout: WorkoutMesg = {
    sport: fit.sport,
    subSport: fit.subSport,
    wktName: asciiName(w.title, 20),
    numValidSteps: mesgs.length,
    ...(w.sport === "swimming" ? { poolLength: options.poolLengthM ?? 25, poolLengthUnit: "metric" } : {}),
  };
  encoder.onMesg(Profile.MesgNum.FILE_ID, fileId);
  encoder.onMesg(Profile.MesgNum.WORKOUT, workout);
  for (const m of mesgs) encoder.onMesg(Profile.MesgNum.WORKOUT_STEP, m);
  return encoder.close();
}

export const workoutFileName = (w: Pick<ExportableWorkout, "date" | "title">) =>
  `RRC-${w.date}-${asciiName(w.title, 40)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}.fit`;
