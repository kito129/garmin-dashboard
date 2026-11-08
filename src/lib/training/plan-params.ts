import { z } from "zod";
import type { GoalKind, Phase } from "./skeleton";

// The numbers that shape a generated plan, gathered in one place so a training model (or the AI
// reviewer) can change them. The classic model is the plan as it was built before models existed.

export const MODELS = ["classic", "polarized", "pyramidal", "threshold", "vertical", "return", "block"] as const;
export type ModelId = (typeof MODELS)[number];
// "auto" picks a model per race: vertical for a mountain race, pyramidal for a road one.
export type ModelChoice = ModelId | "auto";

// Which hard sessions a model asks for.
export type QualityStyle = "mixed" | "intervals" | "threshold" | "hills" | "none";

export type PlanParams = {
  // Most a week of the goal sport may grow over the last full week (1.1 = +10%).
  growth: number;
  // Every how many weeks an easier one comes, and how big it is against the last full week.
  cutbackEvery: number;
  cutback: number;
  // How much the long session grows a week, and its biggest share of the goal sport's week.
  longStepMin: number;
  longShareMax: number;
  // Quality sessions per phase; null keeps the goal's own profile.
  quality: Record<Phase, number> | null;
  qualityStyle: QualityStyle;
  // Share of endurance time to keep easy (zones 1-2).
  lowShare: number;
};

export const MODEL_LABEL: Record<ModelId, string> = {
  classic: "Classic",
  polarized: "Polarized 80/20",
  pyramidal: "Pyramidal",
  threshold: "Sub-threshold",
  vertical: "Vertical (mountain)",
  return: "Return to running",
  block: "Blocks",
};

export const MODEL_DESCRIPTION: Record<ModelId, string> = {
  classic: "Base, build, peak and taper with an easier week every fourth.",
  polarized: "About 80% easy and the rest really hard (VO2 max intervals), little in between (Seiler).",
  pyramidal:
    "Mostly easy, a good share at tempo and threshold, a little very hard (Daniels, Pfitzinger). Suits road races.",
  threshold: "Two or three controlled threshold sessions a week, kept just under the second threshold, the rest easy.",
  vertical:
    "Time and climbing instead of distance: long hilly outings and hill work, for mountain races (Uphill Athlete).",
  return: "Easy running only, small steps and an easier week every third, to come back from a break or an injury.",
  block: "Short blocks focused on one quality, with a deeper easy week every third. For races close together.",
};

const CLASSIC: PlanParams = {
  growth: 1.1,
  cutbackEvery: 4,
  cutback: 0.75,
  longStepMin: 10,
  longShareMax: 0.4,
  quality: null,
  qualityStyle: "mixed",
  lowShare: 0.8,
};

export const MODEL_PARAMS: Record<ModelId, PlanParams> = {
  classic: CLASSIC,
  polarized: {
    ...CLASSIC,
    quality: { base: 1, build: 2, peak: 2, taper: 1 },
    qualityStyle: "intervals",
    lowShare: 0.8,
  },
  pyramidal: { ...CLASSIC, quality: { base: 1, build: 2, peak: 2, taper: 1 }, qualityStyle: "mixed", lowShare: 0.75 },
  threshold: {
    ...CLASSIC,
    quality: { base: 2, build: 3, peak: 2, taper: 1 },
    qualityStyle: "threshold",
    lowShare: 0.75,
  },
  vertical: {
    ...CLASSIC,
    growth: 1.08,
    cutback: 0.7,
    longStepMin: 15,
    longShareMax: 0.5,
    quality: { base: 1, build: 1, peak: 2, taper: 1 },
    qualityStyle: "hills",
    lowShare: 0.85,
  },
  return: {
    ...CLASSIC,
    growth: 1.05,
    cutbackEvery: 3,
    cutback: 0.8,
    longStepMin: 5,
    longShareMax: 0.35,
    quality: { base: 0, build: 0, peak: 0, taper: 0 },
    qualityStyle: "none",
    lowShare: 0.95,
  },
  block: {
    ...CLASSIC,
    cutbackEvery: 3,
    cutback: 0.65,
    quality: { base: 1, build: 3, peak: 2, taper: 1 },
    qualityStyle: "mixed",
    lowShare: 0.75,
  },
};

export function resolveParams(model: ModelId = "classic", overrides: Partial<PlanParams> = {}): PlanParams {
  return { ...MODEL_PARAMS[model], ...overrides };
}

// The model a race is planned with. An explicit choice wins; "auto" starts with the return model while
// an injury is not resolved, then picks by the kind of race.
export function modelFor(
  choice: ModelChoice | undefined,
  race: { kind: GoalKind; trail: boolean },
  options: { injured?: boolean } = {},
): ModelId {
  if (choice && choice !== "auto") return choice;
  if (!choice) return "classic";
  if (options.injured) return "return";
  if (race.trail) return "vertical";
  return race.kind === "general" || race.kind === "cycling" || race.kind === "multisport" ? "classic" : "pyramidal";
}

// The numbers that can be changed by hand or by the reviewer, with their bounds. The same schema
// checks the plan's inputs and the reviewer's setParams change.
export const paramsPatch = z
  .object({
    growth: z.coerce.number().min(1).max(1.2),
    cutbackEvery: z.coerce.number().int().min(2).max(6),
    cutback: z.coerce.number().min(0.4).max(1),
    longStepMin: z.coerce.number().min(0).max(30),
    longShareMax: z.coerce.number().min(0.2).max(0.6),
    lowShare: z.coerce.number().min(0.5).max(1),
  })
  .partial();
