// Order matters: it is the stacking/legend order, most frequent sports first. Their colors are in
// lib/chart-theme.ts (and as --sport-* CSS variables).
export const SPORTS = ["running", "cycling", "hiking", "racket", "swimming", "strength", "mindbody", "other"] as const;
export type Sport = (typeof SPORTS)[number];

// A filter that applies to a whole page: one sport, or every sport.
export type SportFilter = Sport | "all";

export const isSportFilter = (value: unknown): value is SportFilter =>
  value === "all" || (typeof value === "string" && (SPORTS as readonly string[]).includes(value));

export function filterBySport<T extends { sport: Sport }>(items: T[], filter: SportFilter): T[] {
  return filter === "all" ? items : items.filter((item) => item.sport === filter);
}

// The sports that occur in a list, once each, in the stacking order above.
export function sportsIn(items: { sport: Sport }[]): Sport[] {
  const present = new Set(items.map((item) => item.sport));
  return SPORTS.filter((sport) => present.has(sport));
}

export const SPORT_LABELS: Record<Sport, string> = {
  running: "Running",
  cycling: "Cycling",
  swimming: "Swimming",
  hiking: "Hiking & walking",
  racket: "Racket sports",
  strength: "Strength",
  mindbody: "Yoga & pilates",
  other: "Other",
};

// parentTypeId in Garmin's data is not a reliable hierarchy, so group by typeKey.
const BY_TYPE_KEY: Record<string, Sport> = {
  strength_training: "strength",
  hiit: "strength",
  yoga: "mindbody",
  pilates: "mindbody",
  breathwork: "mindbody",
  meditation: "mindbody",
};

const KEYWORDS: [RegExp, Sport][] = [
  [/run/, "running"],
  [/cycl|bik|ride|gravel/, "cycling"],
  [/swim/, "swimming"],
  [/hik|walk|trek|mountaineer/, "hiking"],
  [/tennis|padel|paddel|pickle|squash|badminton|racquet|racket/, "racket"],
  [/strength|weight/, "strength"],
  [/yoga|pilates|breath|meditat/, "mindbody"],
];

// How an activity is named on screen: its own name, else its sport.
export const activityLabel = (a: { name?: string | null; sport: Sport }) => a.name ?? SPORT_LABELS[a.sport];

export function sportFromTypeKey(typeKey: string): Sport {
  const key = typeKey.toLowerCase();
  if (key in BY_TYPE_KEY) return BY_TYPE_KEY[key];
  return KEYWORDS.find(([pattern]) => pattern.test(key))?.[1] ?? "other";
}

const TYPE_LABELS: Record<string, string> = {
  paddelball: "Padel",
  e_bike_fitness: "E-bike",
  e_bike_mountain: "E-MTB",
  mountain_biking: "MTB",
  lap_swimming: "Pool swim",
  open_water_swimming: "Open water swim",
  track_running: "Track run",
  trail_running: "Trail run",
  treadmill_running: "Treadmill run",
  multi_sport: "Multisport",
};

export function typeLabel(typeKey: string): string {
  if (typeKey in TYPE_LABELS) return TYPE_LABELS[typeKey];
  const words = typeKey.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Sports where the route and pace make sense (as opposed to a gym or racket session).
export function hasRoute(sport: Sport): boolean {
  return sport === "running" || sport === "cycling" || sport === "hiking";
}
