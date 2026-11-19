import { z } from "zod";
import { SPORTS, type Sport } from "../metrics/sport";
import { formatDuration } from "../metrics/units";
import type { Intensity } from "./estimate";
import { PACE_ZONES, type PaceZone, type Paces } from "./vdot";

// How a planned workout is described. A compact spec ("5 × 3 min at I pace, 2 min easy") is what
// people and the AI write; expandSpec turns it into concrete steps with your paces and heart-rate
// zones, which is what the watch gets.

export const KINDS: Record<Sport, readonly string[]> = {
  running: [
    "easy",
    "long",
    "recovery",
    "tempo",
    "threshold",
    "intervals",
    "reps",
    "hills",
    "progression",
    "race",
    "brick",
  ],
  cycling: ["easy", "long", "tempo", "threshold", "intervals", "race", "brick"],
  swimming: ["easy", "technique", "intervals"],
  hiking: ["easy", "long"],
  racket: ["match"],
  strength: ["strength"],
  mindbody: ["mobility"],
  other: ["cross"],
};

export const KIND_LABELS: Record<string, string> = {
  easy: "Easy",
  long: "Long",
  recovery: "Recovery",
  tempo: "Tempo",
  threshold: "Threshold",
  intervals: "Intervals",
  reps: "Repetitions",
  hills: "Hills",
  progression: "Progression",
  race: "Race",
  brick: "Brick",
  technique: "Technique",
  match: "Match",
  strength: "Strength",
  mobility: "Mobility",
  cross: "Cross-training",
};

export const DEFAULT_INTENSITY: Record<string, Intensity> = {
  easy: "low",
  long: "low",
  recovery: "low",
  technique: "low",
  mobility: "low",
  cross: "low",
  tempo: "moderate",
  progression: "moderate",
  strength: "moderate",
  threshold: "high",
  intervals: "high",
  reps: "high",
  hills: "high",
  race: "high",
  brick: "high",
  match: "high",
};

export const HR_ZONES = ["Z1", "Z2", "Z3", "Z4", "Z5"] as const;
export const SPEC_ZONES = [...PACE_ZONES, ...HR_ZONES, "hills"] as const;
export type SpecZone = (typeof SPEC_ZONES)[number];

// --- Steps (watch format) -----------------------------------------------------------------------

const duration = z.discriminatedUnion("type", [
  z.object({ type: z.literal("time"), seconds: z.number().positive().max(36_000) }),
  z.object({ type: z.literal("distance"), meters: z.number().positive().max(200_000) }),
  z.object({ type: z.literal("open") }),
]);
const target = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("pace"),
    slowMps: z.number().positive(),
    fastMps: z.number().positive(),
    zone: z.enum(PACE_ZONES).optional(),
  }),
  z.object({
    type: z.literal("hr"),
    low: z.number().int().min(40).max(230),
    high: z.number().int().min(40).max(230),
    zone: z.enum(HR_ZONES).optional(),
  }),
  z.object({ type: z.literal("power"), low: z.number().int().positive(), high: z.number().int().positive() }),
]);
export const stepSchema = z.object({
  kind: z.enum(["warmup", "work", "recovery", "rest", "cooldown", "other"]),
  duration,
  target: target.optional(),
  name: z.string().max(40).optional(),
  note: z.string().max(200).optional(),
});
export const repeatSchema = z.object({
  kind: z.literal("repeat"),
  reps: z.number().int().min(2).max(50),
  steps: z.array(stepSchema).min(1).max(10),
});
export const stepsSchema = z.array(z.union([stepSchema, repeatSchema])).max(30);

export type Step = z.infer<typeof stepSchema>;
export type Repeat = z.infer<typeof repeatSchema>;
export type WorkoutStep = Step | Repeat;
export type StepTarget = z.infer<typeof target>;

// --- Compact spec (what people and the AI write) --------------------------------------------------

export const specSchema = z.object({
  sport: z.enum(SPORTS),
  kind: z.string().min(1).max(20),
  min: z.number().int().min(5, "At least 5 minutes").max(600, "At most 600 minutes"),
  work: z
    .object({
      reps: z.number().int().min(1, "At least 1 repeat").max(30, "At most 30 repeats"),
      min: z.number().positive("Each repeat must be above 0").max(240, "At most 240 minutes").optional(),
      km: z.number().positive("Each repeat must be above 0").max(100, "At most 100 km").optional(),
      zone: z.enum(SPEC_ZONES),
      recMin: z.number().min(0, "The recovery cannot be negative").max(15, "At most 15 minutes").optional(),
    })
    .refine((w) => w.min !== undefined || w.km !== undefined, "work needs min or km")
    .optional(),
});
export type WorkoutSpec = z.infer<typeof specSchema>;

// `trail`: the plan builds toward a mountain race, where pace says little about effort.
export type ZoneContext = { paces: Paces | null; hrBounds: number[] | null; trail?: boolean };

const EASY_KINDS = new Set(["easy", "long", "recovery", "cross"]);

export function targetFor(zone: SpecZone, sport: Sport, ctx: ZoneContext): StepTarget | undefined {
  if ((PACE_ZONES as readonly string[]).includes(zone)) {
    // Easy running (and on trails, all running) follows heart rate when the watch zones are known;
    // M, T, I and R on the road follow pace.
    const byHr = ctx.hrBounds && (zone === "E" || ctx.trail);
    if (sport === "running" && ctx.paces && !byHr) {
      const band = ctx.paces[zone as PaceZone];
      return { type: "pace", slowMps: band.slowMps, fastMps: band.fastMps, zone: zone as PaceZone };
    }
    // Otherwise, and for other sports, the matching heart-rate zone.
    return targetFor(({ E: "Z2", M: "Z3", T: "Z4", I: "Z5", R: "Z5" } as const)[zone as PaceZone], sport, ctx);
  }
  const hrZone = zone === "hills" ? "Z4" : (zone as (typeof HR_ZONES)[number]);
  const index = HR_ZONES.indexOf(hrZone);
  const b = ctx.hrBounds;
  if (!b || b.length < index + 2) return undefined;
  return { type: "hr", low: Math.round(b[index]), high: Math.round(b[index + 1]), zone: hrZone };
}

const midSpeed = (t: StepTarget | undefined) => (t?.type === "pace" ? (t.slowMps + t.fastMps) / 2 : null);
const EASY_SPEED_FALLBACK = 2.8; // m/s, only to size distance-based steps when no pace is known

export function stepSeconds(step: Step, easySpeed: number | null): number {
  if (step.duration.type === "time") return step.duration.seconds;
  if (step.duration.type === "distance")
    return step.duration.meters / (midSpeed(step.target) ?? easySpeed ?? EASY_SPEED_FALLBACK);
  return 0;
}

export function stepsSeconds(steps: WorkoutStep[], easySpeed: number | null = null): number {
  return steps.reduce(
    (sum, s) =>
      sum +
      (s.kind === "repeat"
        ? s.reps * s.steps.reduce((acc, inner) => acc + stepSeconds(inner, easySpeed), 0)
        : stepSeconds(s, easySpeed)),
    0,
  );
}

// Warm-up and cool-down fill whatever the main set leaves of the planned minutes.
export function expandSpec(spec: WorkoutSpec, ctx: ZoneContext): WorkoutStep[] {
  const easy =
    spec.sport === "running" || spec.sport === "cycling" || spec.sport === "hiking"
      ? targetFor("E", spec.sport, ctx)
      : undefined;
  const total = spec.min * 60;
  if (!spec.work) {
    const target = EASY_KINDS.has(spec.kind) ? easy : undefined;
    return [
      {
        kind: spec.kind === "recovery" ? "recovery" : "work",
        duration: { type: "time", seconds: total },
        ...(target ? { target } : {}),
      },
    ];
  }

  const { reps, min, km, zone, recMin } = spec.work;
  const workTarget = targetFor(zone, spec.sport, ctx);
  const work: Step = {
    kind: "work",
    duration: km !== undefined ? { type: "distance", meters: km * 1000 } : { type: "time", seconds: (min ?? 0) * 60 },
    ...(workTarget ? { target: workTarget } : {}),
    ...(zone === "hills" ? { note: "uphill" } : {}),
  };
  const recovery: Step | null =
    reps > 1 && recMin
      ? { kind: "recovery", duration: { type: "time", seconds: recMin * 60 }, ...(easy ? { target: easy } : {}) }
      : null;
  const main: WorkoutStep[] =
    reps > 1 ? [{ kind: "repeat", reps, steps: recovery ? [work, recovery] : [work] }] : [work];

  const mainSeconds = stepsSeconds(main, midSpeed(easy));
  const left = Math.max(0, total - mainSeconds);
  const cooldown = Math.min(600, Math.round(left / 3 / 60) * 60);
  const warmup = Math.max(0, Math.round((left - cooldown) / 60) * 60);
  return [
    ...(warmup >= 120
      ? [
          {
            kind: "warmup" as const,
            duration: { type: "time" as const, seconds: warmup },
            ...(easy ? { target: easy } : {}),
          },
        ]
      : []),
    ...main,
    ...(cooldown >= 120
      ? [
          {
            kind: "cooldown" as const,
            duration: { type: "time" as const, seconds: cooldown },
            ...(easy ? { target: easy } : {}),
          },
        ]
      : []),
  ];
}

const pace = (mps: number) => formatDuration(1000 / mps);
const minutesText = (seconds: number) => (seconds % 60 ? formatDuration(seconds) : `${seconds / 60}'`);

function targetText(t: StepTarget | undefined): string {
  if (!t) return "";
  if (t.type === "pace") return ` @ ${t.zone ? `${t.zone} ` : ""}${pace(t.fastMps)}–${pace(t.slowMps)}/km`;
  if (t.type === "hr") return ` @ ${t.zone ? `${t.zone} ` : ""}${t.low}–${t.high} bpm`;
  return ` @ ${t.low}–${t.high} W`;
}

function stepText(s: Step): string {
  const d =
    s.duration.type === "time"
      ? minutesText(s.duration.seconds)
      : s.duration.type === "distance"
        ? `${Number((s.duration.meters / 1000).toFixed(2))} km`
        : "open";
  const label =
    s.kind === "warmup"
      ? " warm-up"
      : s.kind === "cooldown"
        ? " cool-down"
        : s.kind === "recovery" || s.kind === "rest"
          ? ` ${s.kind}`
          : "";
  return `${d}${label}${targetText(s.target)}${s.note ? ` (${s.note})` : ""}`;
}

// One line for lists, calendars and the .ics export.
export function describeSteps(steps: WorkoutStep[]): string {
  return steps
    .map((s) => (s.kind === "repeat" ? `${s.reps}× (${s.steps.map(stepText).join(", ")})` : stepText(s)))
    .join(" · ");
}
