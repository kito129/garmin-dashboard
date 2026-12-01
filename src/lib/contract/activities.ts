import { z } from "zod";
import type { GOAL_SPORTS } from "./plans";
import type { InsightState } from "./ai";
import type { Streams } from "../fit/parse";
import type { Sport } from "../metrics/sport";
import type { Split } from "../metrics/splits";
import type { Zone } from "../metrics/zones";

// A raw JSON object from Garmin or a FIT file, whose keys the UI reads one by one.
export type Fields = Record<string, unknown>;

export type PadelSet = { us: number; them: number; superTiebreak?: boolean };

export type PadelMatch = { sets: PadelSet[]; partner: string | null; opponents: string | null };

// An activity as the API sends it: the typed columns without the heavy raw JSON and sync bookkeeping.
// A column added to the table must be added here by hand.
export type ActivityRow = {
  id: number;
  name: string | null;
  typeKey: string;
  sport: Sport;
  eventType: string | null;
  startLocal: string; // 'YYYY-MM-DD HH:mm:ss', as Garmin returns it
  startUtc: number; // epoch ms
  distanceM: number | null;
  durationS: number | null;
  movingS: number | null;
  elapsedS: number | null;
  elevGainM: number | null;
  elevLossM: number | null;
  avgSpeedMps: number | null;
  maxSpeedMps: number | null;
  avgHr: number | null;
  maxHr: number | null;
  calories: number | null;
  avgPowerW: number | null;
  normPowerW: number | null;
  avgCadence: number | null;
  aerobicTe: number | null;
  anaerobicTe: number | null;
  trainingLoad: number | null;
  startLat: number | null;
  startLon: number | null;
  locationName: string | null;
  favorite: boolean;
  fitStatus: "pending" | "done" | "missing" | "error";
};

// A row of the activity list: the activity, a few numbers from Garmin's raw summary and your annotations.
export type ActivityListItem = ActivityRow & {
  gapMps: number | null;
  // Fastest time (s) over these distances within the activity, for runs.
  best1k: number | null;
  best5k: number | null;
  best10k: number | null;
  bestHalf: number | null;
  note: string | null;
  padelSets: PadelSet[] | null;
  padelPartner: string | null;
  padelOpponents: string | null;
};
// Sums over every activity that matched a search, not only the returned rows. Time is moving time, else duration.
export type SearchTotals = { count: number; distance: number; time: number; elevGain: number; load: number };

// GET /api/activities/search?sports&from&to&q&textAll&similarTo&limit
// - sports: comma list of sports; from/to: YYYY-MM-DD, inclusive; q: the text.
// - textAll=true widens q from name, place and note to the type, padel partner and opponents.
// - similarTo: an activity id; rows are then the similar activities, newest first.
// - limit: a number (clamped to 1..50), "none" for every row, or omitted for 20.
export type ActivitySearchParams = {
  sports?: Sport[];
  from?: string;
  to?: string;
  q?: string;
  textAll?: boolean;
  similarTo?: number;
  limit?: number | null; // null: every row
};

export type ActivitySearchResult = {
  total: number; // how many matched, whatever the limit
  rows: ActivityListItem[];
  counts: Partial<Record<Sport, number>>; // activities per sport over the whole history, ignoring the filters
  totals: SearchTotals;
};

// GET /api/activities/references?sport&distanceKm&before&includeId: the activities a goal can be measured
// against, newest first, at most 40. The rows are ActivityListItem[].
// - sport: a goal sport, so "multisport" too; distanceKm: the goal's distance, which limits the rows to ±35%.
// - before: YYYY-MM-DD, the event date; includeId: an activity that is always listed (the saved reference).
export type ReferenceChoicesParams = {
  sport: (typeof GOAL_SPORTS)[number];
  distanceKm?: number;
  before?: string;
  includeId?: number;
};

export type Stat = { label: string; value: string; sub?: string };

export type ActivityView = {
  activity: ActivityRow;
  stats: Stat[];
  hrZones: Zone[] | null;
  powerZones: Zone[] | null;
  bestEfforts: { label: string; seconds: number; meters: number }[];
  laps: Fields[];
  streams: Streams | null;
  description: string | null;
  note: string | null;
  padel: PadelMatch | null;
  insight: InsightState;
  // Ids of comparable activities, best match first.
  similarIds: number[];
};

export type CompareItem = {
  id: number;
  name: string;
  sport: Sport;
  typeKey: string;
  startLocal: string;
  stats: {
    distanceM: number | null;
    movingS: number | null;
    avgSpeedMps: number | null;
    gapMps: number | null;
    elevGainM: number | null;
    avgHr: number | null;
    maxHr: number | null;
    avgPowerW: number | null;
    avgCadence: number | null;
    trainingLoad: number | null;
    aerobicTe: number | null;
    calories: number | null;
  };
  streams: Streams | null;
  splits: Split[];
  hrZones: Zone[] | null;
};

// The reference activity (the first) decides the sport and the split length.
export type CompareData = { sport: Sport; splitEvery: number; items: CompareItem[] };

// The explorer search box stops here, and GET /api/activities/search rejects anything longer.
export const SEARCH_TEXT_MAX = 200;

export const MAX_NOTE_LENGTH = 10_000;

export const noteInput = z.object({
  text: z.string().max(MAX_NOTE_LENGTH, `Notes are limited to ${MAX_NOTE_LENGTH} characters`),
});

export const padelMatchInput = z.object({
  sets: z.array(z.object({ us: z.coerce.number(), them: z.coerce.number(), superTiebreak: z.boolean().optional() })),
  partner: z.unknown().optional(),
  opponents: z.unknown().optional(),
});
