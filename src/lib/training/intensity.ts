import type { Sport } from "../metrics/sport";
import { type Intensity, INTENSITIES, intensityOf } from "./estimate";
import type { WorkoutSpec } from "./workout";

// How training time splits into low, moderate and high intensity (a three-zone model, as Seiler's:
// heart-rate zones 1-2 are low, 3 moderate, 4-5 high). One rule for planned workouts and done
// activities, so the plan's intensity chart and the 80/20 check in validate.ts always agree.

export type Split = Record<Intensity, number>; // seconds

// Share of endurance time a plan aims to keep easy, unless a training model says otherwise.
export const TARGET_LOW_SHARE = 0.8;

// Gym and mat sessions are not endurance time and are not steered by heart rate.
const NOT_ENDURANCE: Sport[] = ["strength", "mindbody"];

// Zones of a structured session's main set, by how hard they are.
export const MODERATE_ZONES = ["M", "Z3"];
export const HIGH_ZONES = ["T", "I", "R", "Z4", "Z5", "hills"];

export const emptySplit = (): Split => ({ low: 0, moderate: 0, high: 0 });

// Minutes in a session's main set when its zone is one of `zones`, 0 otherwise. Distance reps are
// counted at 5 min/km, near enough for a share.
export function workMinutes(spec: WorkoutSpec | null | undefined, zones: string[]): number {
  const work = spec?.work;
  if (!work || !zones.includes(work.zone)) return 0;
  return work.reps * (work.min ?? (work.km ? work.km * 5 : 0));
}

// Low = zones 1-2, moderate = zone 3, high = zones 4-5; null without at least a minute of data.
export function zoneShares(zoneS: number[] | null | undefined): Split | null {
  if (!zoneS || zoneS.length < 5) return null;
  const total = zoneS.reduce((sum, s) => sum + (s || 0), 0);
  if (total < 60) return null;
  return {
    low: ((zoneS[0] || 0) + (zoneS[1] || 0)) / total,
    moderate: (zoneS[2] || 0) / total,
    high: ((zoneS[3] || 0) + (zoneS[4] || 0)) / total,
  };
}

export type DistItem = {
  sport: Sport;
  kind: string;
  seconds: number | null;
  // A planned workout: its intensity and structure.
  intensity?: Intensity | null;
  spec?: WorkoutSpec | null;
  fixed?: boolean;
  // A done activity: seconds in heart-rate zones 1-5 and Garmin's training-benefit label.
  zoneS?: number[] | null;
  teLabel?: string | null;
};

// One item's seconds by intensity, or null when nothing says how hard it was.
export function itemSplit(item: DistItem): Split | null {
  const seconds = item.seconds ?? 0;
  if (seconds <= 0) return null;
  const shares = zoneShares(item.zoneS);
  if (shares) return { low: shares.low * seconds, moderate: shares.moderate * seconds, high: shares.high * seconds };
  if (item.intensity) {
    // For a structured session only the main set is hard, not the warm-up and cool-down.
    if (item.intensity !== "low" && item.spec?.work) {
      const moderate = Math.min(seconds, workMinutes(item.spec, MODERATE_ZONES) * 60);
      const high = Math.min(seconds - moderate, workMinutes(item.spec, HIGH_ZONES) * 60);
      return { low: seconds - moderate - high, moderate, high };
    }
    return { ...emptySplit(), [item.intensity]: seconds };
  }
  const label = intensityOf(item.teLabel);
  return label ? { ...emptySplit(), [label]: seconds } : null;
}

export type Distribution = { split: Split; unratedS: number };

// Endurance time by intensity. Strength and yoga are never counted. Fixed commitments and races
// are, unless the caller judges only what the plan can change (validate.ts).
export function intensityDistribution(
  items: DistItem[],
  options: { includeFixed?: boolean; includeRace?: boolean } = {},
): Distribution {
  const { includeFixed = true, includeRace = true } = options;
  const split = emptySplit();
  let unratedS = 0;
  for (const item of items) {
    if (NOT_ENDURANCE.includes(item.sport)) continue;
    if (!includeFixed && item.fixed) continue;
    if (!includeRace && item.kind === "race") continue;
    const s = itemSplit(item);
    if (!s) {
      unratedS += item.seconds ?? 0;
      continue;
    }
    for (const k of INTENSITIES) split[k] += s[k];
  }
  return { split, unratedS };
}

export const splitTotal = (s: Split) => s.low + s.moderate + s.high;

export function lowShare(s: Split): number | null {
  const total = splitTotal(s);
  return total > 0 ? s.low / total : null;
}

export function addSplits(a: Split, b: Split): Split {
  return { low: a.low + b.low, moderate: a.moderate + b.moderate, high: a.high + b.high };
}
