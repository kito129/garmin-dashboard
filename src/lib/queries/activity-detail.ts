import { eq } from "drizzle-orm";
import { getDb, type Db } from "../db";
import type { Fields } from "../contract/activities";
import { activities, activityFit } from "../db/schema";
import { decodeStreams, type Streams } from "../fit/parse";
import type { Sport } from "../metrics/sport";

export type ActivityDetail = {
  activity: Omit<typeof activities.$inferSelect, "sport"> & { sport: Sport };
  raw: Fields;
  streams: Streams | null;
  laps: Fields[];
  session: Fields | null;
  timeInZone: Fields[];
  lengths: Fields[];
};

export function getActivityDetail(id: number, db: Db = getDb()): ActivityDetail | null {
  const activity = db.select().from(activities).where(eq(activities.id, id)).get();
  if (!activity) return null;
  const fit = db.select().from(activityFit).where(eq(activityFit.activityId, id)).get();

  return {
    activity: { ...activity, sport: activity.sport as Sport },
    raw: activity.raw as Fields,
    streams: fit?.streams ? decodeStreams(fit.streams) : null,
    laps: (fit?.laps as Fields[] | null) ?? [],
    session: (fit?.session as Fields | null) ?? null,
    timeInZone: (fit?.timeInZone as Fields[] | null) ?? [],
    lengths: (fit?.lengths as Fields[] | null) ?? [],
  };
}
