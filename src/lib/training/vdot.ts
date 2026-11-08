import { addDays } from "../dates";

// Jack Daniels' VDOT from the Daniels/Gilbert equations: oxygen cost of running at speed v
// (m/min) and the fraction of VO2max that can be sustained for t minutes. VDOT is the VO2max a
// race result implies; it predicts other race times and sets the training paces.

const vo2AtSpeed = (v: number) => -4.6 + 0.182258 * v + 0.000104 * v * v;
const sustainableFraction = (t: number) =>
  0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);

export function vdotFromEffort(distanceM: number, timeS: number): number {
  const t = timeS / 60;
  return vo2AtSpeed(distanceM / t) / sustainableFraction(t);
}

// VDOT falls steadily as the time over a distance grows, so bisection is safe.
export function predictTime(vdot: number, distanceM: number): number {
  let lo = distanceM / 500;
  let hi = distanceM / 50;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (vdotFromEffort(distanceM, mid * 60) > vdot) lo = mid;
    else hi = mid;
  }
  return ((lo + hi) / 2) * 60;
}

// Speed (m/s) at which oxygen cost equals a fraction of VDOT: the root of the VO2 quadratic.
export function speedAtFraction(vdot: number, fraction: number): number {
  const a = 0.000104;
  const b = 0.182258;
  const c = -(4.6 + fraction * vdot);
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a) / 60;
}

export type PaceZone = "E" | "M" | "T" | "I" | "R";
export const PACE_ZONES: PaceZone[] = ["E", "M", "T", "I", "R"];
export type PaceBand = { slowMps: number; fastMps: number };
export type Paces = Record<PaceZone, PaceBand>;

const secPerKm = (mps: number) => 1000 / mps;
const fromSecPerKm = (s: number) => 1000 / s;
const band = (centerMps: number, halfWidthS: number): PaceBand => ({
  slowMps: fromSecPerKm(secPerKm(centerMps) + halfWidthS),
  fastMps: fromSecPerKm(secPerKm(centerMps) - halfWidthS),
});

export const MARATHON_M = 42_195;

// Easy 62–70% of VDOT, marathon = predicted marathon pace, threshold 88%, interval 95–100%,
// repetition = interval pace less 6 s per 400 m.
export function trainingPaces(vdot: number): Paces {
  const interval = speedAtFraction(vdot, 0.975);
  return {
    E: { slowMps: speedAtFraction(vdot, 0.62), fastMps: speedAtFraction(vdot, 0.7) },
    M: band(MARATHON_M / predictTime(vdot, MARATHON_M), 5),
    T: band(speedAtFraction(vdot, 0.88), 5),
    I: { slowMps: speedAtFraction(vdot, 0.95), fastMps: speedAtFraction(vdot, 1) },
    R: band(fromSecPerKm(secPerKm(interval) - 15), 5),
  };
}

export const RACE_DISTANCES: { label: string; meters: number }[] = [
  { label: "5K", meters: 5_000 },
  { label: "10K", meters: 10_000 },
  { label: "Half marathon", meters: 21_097.5 },
  { label: "Marathon", meters: MARATHON_M },
];

// --- Choosing the VDOT to train with --------------------------------------------------------

export type EffortCandidate = {
  activityId: number;
  name: string | null;
  date: string; // YYYY-MM-DD
  kind: "race" | "split";
  distanceM: number;
  timeS: number;
};

export type VdotEstimate = {
  value: number;
  measured: number; // before the detraining adjustment
  confidence: "high" | "medium" | "low";
  source: EffortCandidate | null; // null for a manual value
  detraining: { gapDays: number; factor: number } | null;
  manual: boolean;
};

const WINDOW_DAYS = 120;
const FALLBACK_DAYS = 365;
// GPS errors make a split jump far above everything else; a real good day is a few points better.
const GLITCH_POINTS = 5;
// After a month of running again, the fitness lost in an earlier break has mostly come back.
const RECENT_BREAK_DAYS = 28;

// Longest stretch without a run between `from` and today, counting the open gap up to today.
// With `endingFrom`, only gaps that end on or after that day count.
export function longestRunGap(
  runDates: string[],
  from: string,
  today: string,
  endingFrom = from,
): { days: number; start: string; end: string } {
  const dates = [...new Set(runDates.filter((d) => d >= from && d <= today))].sort();
  let best = { days: 0, start: from, end: from };
  let previous = from;
  for (const date of [...dates, today]) {
    const days = Math.round((Date.parse(date) - Date.parse(previous)) / 86_400_000);
    if (date >= endingFrom && days > best.days) best = { days, start: previous, end: date };
    previous = date;
  }
  return best;
}

// Roughly Daniels' table for time off: nothing for 5 days, then about 0.3% of VDOT per day, at
// most 20%. Aerobic cross-training (at least 2 sessions a week during the gap) halves the loss.
export function detrainingFactor(gapDays: number, crossSessionsPerWeek: number): number {
  if (gapDays <= 5) return 1;
  const loss = Math.min(0.2, 0.003 * (gapDays - 5));
  return 1 - (crossSessionsPerWeek >= 2 ? loss / 2 : loss);
}

export function pickVdot(
  candidates: EffortCandidate[],
  { today, runDates, crossDates }: { today: string; runDates: string[]; crossDates: string[] },
): VdotEstimate | null {
  const within = (days: number) => candidates.filter((c) => c.date <= today && c.date >= addDays(today, -days));
  let pool = within(WINDOW_DAYS);
  const fallback = pool.length === 0;
  if (fallback) pool = within(FALLBACK_DAYS);
  if (!pool.length) return null;

  const ranked = pool.map((c) => ({ c, v: vdotFromEffort(c.distanceM, c.timeS) })).sort((a, b) => b.v - a.v);
  // A split far above everything else is more likely GPS noise than fitness.
  const chosen =
    ranked[0].c.kind === "split" && ranked[1] && ranked[0].v - ranked[1].v > GLITCH_POINTS ? ranked[1] : ranked[0];

  const gap = longestRunGap(runDates, chosen.c.date, today, addDays(today, -RECENT_BREAK_DAYS));
  const weeks = Math.max(1, gap.days / 7);
  const cross = crossDates.filter((d) => d > gap.start && d < gap.end).length / weeks;
  const factor = detrainingFactor(gap.days, cross);
  return {
    value: chosen.v * factor,
    measured: chosen.v,
    confidence: fallback ? "low" : chosen.c.kind === "race" ? "high" : "medium",
    source: chosen.c,
    detraining: factor < 1 ? { gapDays: gap.days, factor } : null,
    manual: false,
  };
}
