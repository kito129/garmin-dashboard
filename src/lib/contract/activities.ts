import { z } from "zod";
import type { InsightState } from "../ai/feedback";
import type { Streams } from "../fit/parse";
import type { Sport } from "../metrics/sport";
import type { Split } from "../metrics/splits";
import type { Zone } from "../metrics/zones";
import type { ActivityDetail, Fields } from "../queries/activity-detail";
import type { PadelMatch } from "../queries/annotations";

export type Stat = { label: string; value: string; sub?: string };

export type ActivityView = {
  activity: ActivityDetail["activity"];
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

export const noteInput = z.object({ text: z.string() });

export const padelMatchInput = z.object({
  sets: z.array(z.object({ us: z.coerce.number(), them: z.coerce.number(), superTiebreak: z.boolean().optional() })),
  partner: z.unknown().optional(),
  opponents: z.unknown().optional(),
});
