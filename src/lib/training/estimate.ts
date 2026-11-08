import { SPORTS, type Sport } from "../metrics/sport";

export type Intensity = "low" | "moderate" | "high";
export const INTENSITIES: Intensity[] = ["low", "moderate", "high"];
export const INTENSITY_LABEL: Record<Intensity, string> = { low: "Low", moderate: "Moderate", high: "High" };

// Garmin's primary training benefit, grouped into the three intensities plans work with.
const INTENSITY_OF_LABEL: Record<string, Intensity> = {
  RECOVERY: "low",
  AEROBIC_BASE: "low",
  TEMPO: "moderate",
  LACTATE_THRESHOLD: "moderate",
  VO2MAX: "high",
  ANAEROBIC_CAPACITY: "high",
  SPEED: "high",
};

export function intensityOf(teLabel: string | null | undefined): Intensity | null {
  return (teLabel && INTENSITY_OF_LABEL[teLabel]) || null;
}

// E-bike rides carry almost no training load; they would drag every cycling number down.
export const isEbike = (typeKey: string) => typeKey.startsWith("e_bike");

const DURATION_SPORTS: Sport[] = ["racket", "strength", "mindbody", "swimming"];

// Court, gym, mat and pool sessions have little "moving" time (27 of 92 minutes for a padel
// match, 22 of 44 for a pool swim with its rests at the wall), so the whole session counts there.
export function sessionSeconds(a: { sport: Sport; movingS: number | null; durationS: number | null }): number | null {
  return DURATION_SPORTS.includes(a.sport) ? a.durationS : (a.movingS ?? a.durationS);
}

type LoadSample = {
  sport: Sport;
  typeKey: string;
  teLabel: string | null;
  trainingLoad: number | null;
  movingS: number | null;
  durationS: number | null;
};
export type Calibration = Record<Sport, Record<Intensity, { perMin: number; n: number }>>;

const MIN_SAMPLES = 3;
const SPREAD: Record<Intensity, number> = { low: 0.8, moderate: 1.2, high: 1.6 };
// Training load per minute when a sport has too little history; roughly Garmin's EPOC scale.
const DEFAULT_PER_MIN: Record<Sport, number> = {
  running: 2,
  cycling: 1.6,
  hiking: 1.2,
  racket: 0.5,
  swimming: 1.6,
  strength: 0.8,
  mindbody: 0.15,
  other: 1.2,
};

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

// Median training load per minute for each sport and intensity, from your own history. Thin
// buckets fall back to the sport's median spread by intensity, then to a default table.
export function calibrate(activities: LoadSample[]): Calibration {
  const out = {} as Calibration;
  for (const sport of SPORTS) {
    const samples = activities.flatMap((a) => {
      const s = sessionSeconds(a);
      if (a.sport !== sport || isEbike(a.typeKey) || !a.trainingLoad || !s || s < 300) return [];
      return [{ perMin: a.trainingLoad / (s / 60), intensity: intensityOf(a.teLabel) }];
    });
    const sportMedian = samples.length >= MIN_SAMPLES ? median(samples.map((x) => x.perMin)) : null;
    out[sport] = Object.fromEntries(
      INTENSITIES.map((intensity) => {
        const bucket = samples.filter((x) => x.intensity === intensity).map((x) => x.perMin);
        if (bucket.length >= MIN_SAMPLES) return [intensity, { perMin: median(bucket), n: bucket.length }];
        const base = sportMedian ?? DEFAULT_PER_MIN[sport];
        return [intensity, { perMin: base * SPREAD[intensity], n: bucket.length }];
      }),
    ) as Calibration[Sport];
  }
  return out;
}

export function estimateLoad(sport: Sport, intensity: Intensity, durationS: number, calibration: Calibration): number {
  return Math.round(calibration[sport][intensity].perMin * (durationS / 60));
}
