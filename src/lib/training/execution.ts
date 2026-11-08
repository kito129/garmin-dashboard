import type { Sport } from "../metrics/sport";
import { type Intensity, intensityOf } from "./estimate";
import { zoneShares } from "./intensity";
import { isQualityKind } from "./kinds";
import { climbPerKm, isSameSport } from "./match";

// How well a planned workout was carried out, 0-100, from three parts:
// - volume: time (or distance) against the plan; for a stand-in of another sport, training load;
// - intensity: time in heart-rate zones against the planned intensity (Garmin's training-benefit
//   label when there are no zones);
// - specificity: how close the activity is to what was asked (a hike for a long run is 0.7) and,
//   for quality sessions, whether the effort reached quality (lactate threshold, VO2 max).
// Each part comes with a short note when it costs points, so the score explains itself.

export type ExecPlanned = {
  sport: Sport;
  kind: string;
  intensity: Intensity;
  durationS: number | null;
  distanceM?: number | null;
  estLoad?: number | null;
  // Climbing asked of a trail long run, when the plan sets one.
  climbM?: number | null;
};

export type ExecActivity = {
  sport: Sport;
  seconds: number | null;
  distanceM?: number | null;
  elevGainM?: number | null;
  trainingLoad?: number | null;
  teLabel?: string | null;
  // Seconds in heart-rate zones 1-5, as Garmin reports them.
  zoneS?: number[] | null;
  name?: string | null;
  typeKey?: string;
};

export type Execution = {
  score: number; // 0-100
  volume: number; // 0-1
  intensity: number | null; // 0-1, null when the sport has no meaningful intensity (padel, yoga)
  specificity: number; // 0-1
  ratio: number | null; // actual / planned volume
  // What stood in for the workout, when the activity is of another sport.
  standIn: string | null;
  // What cost points, most telling first.
  notes: string[];
};

const WEIGHTS = { volume: 0.4, intensity: 0.4, specificity: 0.2 };
// Sports whose sessions are not steered by heart rate.
const NO_INTENSITY: Sport[] = ["racket", "strength", "mindbody"];
const QUALITY_LABELS = ["LACTATE_THRESHOLD", "VO2MAX", "ANAEROBIC_CAPACITY", "SPEED"];
// An activity with at least this share of its time in zones 4-5 was hard; with this share in
// zones 1-2 it was easy.
const HARD_SHARE = 0.25;
const EASY_SHARE = 0.6;
// Hill work climbs at least this many metres per kilometre.
const HILLS_M_PER_KM = 15;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const minutes = (s: number) => `${Math.round(s / 60)}'`;
const pct = (x: number) => `${Math.round(x * 100)}%`;

// The intensity an activity was actually done at: zones first, then Garmin's label.
export function actualIntensity(a: Pick<ExecActivity, "zoneS" | "teLabel">): Intensity | null {
  const shares = zoneShares(a.zoneS);
  if (shares) {
    if (shares.high >= HARD_SHARE) return "high";
    if (shares.low >= EASY_SHARE) return "low";
    return "moderate";
  }
  return intensityOf(a.teLabel);
}

// Doing a bit less or quite a bit more is fine; well short loses in proportion, far over a little
// (a longer yoga session or easy ride is rarely a problem).
function volumeScore(ratio: number): number {
  if (ratio < 0.9) return clamp01(ratio / 0.9);
  if (ratio <= 1.5) return 1;
  return Math.max(0.6, 1 - (ratio - 1.5) / 4);
}

const LEVEL: Record<Intensity, number> = { low: 0, moderate: 1, high: 2 };

function intensityScore(
  planned: Intensity,
  kind: string,
  a: ExecActivity,
): { score: number; note: string | null } | null {
  const shares = zoneShares(a.zoneS);
  const label = a.teLabel && a.teLabel !== "UNKNOWN" ? a.teLabel.replace(/_/g, " ").toLowerCase() : null;
  if (shares) {
    const hardS = a.zoneS ? (a.zoneS[3] || 0) + (a.zoneS[4] || 0) : 0;
    if (planned === "low") {
      const score = clamp01((shares.low + 0.5 * shares.moderate) / 0.8);
      // Garmin's label only helps when it agrees that the session was not easy.
      const hardLabel = label && intensityOf(a.teLabel) !== "low" ? `as ${label}` : "harder";
      const note =
        score < 0.8 ? `Meant easy, done ${hardLabel}: ${pct(shares.low)} in Z1-2, ${minutes(hardS)} in Z4-5` : null;
      return { score, note };
    }
    if (planned === "moderate") {
      const score = clamp01((shares.moderate + shares.high) / 0.4) - Math.max(0, shares.high - 0.6);
      return {
        score: clamp01(score),
        note: score < 0.8 ? `Meant steady, ${pct(shares.moderate + shares.high)} at Z3 or above` : null,
      };
    }
    const score = clamp01(shares.high / 0.15);
    return { score, note: score < 0.8 ? `Meant hard, only ${minutes(hardS)} in Z4-5` : null };
  }
  const actual = intensityOf(a.teLabel);
  if (!actual) return null;
  // Garmin calls threshold work "lactate threshold" or "tempo", which estimate.ts files as
  // moderate; for a planned threshold or tempo session that is exactly right.
  if (
    planned === "high" &&
    (kind === "threshold" || kind === "tempo") &&
    (a.teLabel === "LACTATE_THRESHOLD" || a.teLabel === "TEMPO")
  )
    return { score: 1, note: null };
  const steps = Math.abs(LEVEL[actual] - LEVEL[planned]);
  const score = [1, 0.5, 0.2][steps];
  return { score, note: steps ? `Meant ${planned}, Garmin rated it ${label ?? actual}` : null };
}

export function scoreExecution(p: ExecPlanned, a: ExecActivity, spec = 1): Execution {
  const notes: string[] = [];
  const sameSport = isSameSport(p, a);

  // Volume: time, else distance; a stand-in by training load.
  let ratio: number | null = null;
  if (!sameSport && p.estLoad && a.trainingLoad) ratio = a.trainingLoad / p.estLoad;
  else if (p.durationS && a.seconds) ratio = a.seconds / p.durationS;
  else if (p.distanceM && a.distanceM) ratio = a.distanceM / p.distanceM;
  const volume = ratio === null ? 1 : volumeScore(ratio);
  if (ratio !== null && volume < 0.9)
    notes.push(
      ratio < 1
        ? `${pct(ratio)} of the planned ${sameSport ? "time" : "load"}`
        : `${pct(ratio)} of the planned ${sameSport ? "time" : "load"}, well over`,
    );

  // Intensity, for sports steered by heart rate.
  const steered = !NO_INTENSITY.includes(p.sport) && !NO_INTENSITY.includes(a.sport);
  const rated = steered ? intensityScore(p.intensity, p.kind, a) : null;
  if (rated?.note) notes.push(rated.note);

  // Specificity: the stand-in factor, the quality of a quality session, the climbing of a trail long.
  let specificity = spec;
  const standIn = spec < 1 ? `${a.name ?? a.sport} for a planned ${p.sport} ${p.kind} (${pct(spec)} specific)` : null;
  // Without a rating (no heart-rate data) there is nothing to hold against the session.
  if (
    sameSport &&
    (isQualityKind(p.kind) || p.kind === "race") &&
    p.intensity === "high" &&
    a.teLabel &&
    intensityOf(a.teLabel)
  ) {
    const reached = QUALITY_LABELS.includes(a.teLabel) ? 1 : a.teLabel === "TEMPO" ? 0.6 : 0.3;
    if (reached < 1) notes.push(`Quality not reached: Garmin rated it ${a.teLabel.replace(/_/g, " ").toLowerCase()}`);
    specificity *= reached;
  }
  const perKm = climbPerKm(a);
  if (p.kind === "hills" && sameSport && perKm !== null && perKm < HILLS_M_PER_KM) {
    notes.push(`Hills asked, ${Math.round(perKm)} m/km climbed`);
    specificity *= 0.6;
  }
  // Indoor and watch-less sessions have no elevation: nothing to hold against them.
  if (p.climbM && p.climbM > 0 && a.elevGainM != null) {
    const climbed = clamp01((a.elevGainM ?? 0) / p.climbM);
    if (climbed < 0.8) notes.push(`${Math.round(a.elevGainM ?? 0)} of ${Math.round(p.climbM)} m climbed`);
    specificity *= 0.5 + 0.5 * climbed;
  }

  const parts = rated
    ? WEIGHTS.volume * volume + WEIGHTS.intensity * rated.score + WEIGHTS.specificity * specificity
    : (WEIGHTS.volume * volume + WEIGHTS.specificity * specificity) / (WEIGHTS.volume + WEIGHTS.specificity);
  return {
    score: Math.round(100 * clamp01(parts)),
    volume,
    intensity: rated?.score ?? null,
    specificity,
    ratio,
    standIn,
    notes,
  };
}
