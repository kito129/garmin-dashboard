import { and, desc, eq } from "drizzle-orm";
import { todayLocal } from "../dates";
import { getDb, type Db } from "../db";
import { type InjuryRow, injuries, type PainLogRow, painLogs } from "../db/schema";
import { assessRisk, type RiskActivity, type RiskReport } from "../training/injury-risk";
import type { InjuryInput, PainInput } from "../training/injury-schemas";
import { trainingActivities } from "./training";

export type Injury = InjuryRow;
export type PainLog = PainLogRow;

export function listInjuries(db: Db = getDb()): Injury[] {
  return db.select().from(injuries).orderBy(desc(injuries.startDate)).all();
}

export function getInjury(id: number, db: Db = getDb()): Injury | null {
  return db.select().from(injuries).where(eq(injuries.id, id)).get() ?? null;
}

// The injury plans have to respect: the latest one not resolved yet.
export function currentInjury(db: Db = getDb()): Injury | null {
  return listInjuries(db).find((i) => i.status !== "resolved") ?? null;
}

export function createInjury(input: InjuryInput, db: Db = getDb()): Injury {
  const now = Date.now();
  return db.insert(injuries).values({ ...input, createdAt: now, updatedAt: now }).returning().get();
}

export function updateInjury(id: number, patch: Partial<InjuryInput>, db: Db = getDb()): Injury | null {
  // Resolving an injury gives it an end date, today unless one is given.
  const endDate = patch.status === "resolved" && patch.endDate === undefined ? todayLocal() : patch.endDate;
  return (
    db
      .update(injuries)
      .set({ ...patch, ...(endDate === undefined ? {} : { endDate }), updatedAt: Date.now() })
      .where(eq(injuries.id, id))
      .returning()
      .get() ?? null
  );
}

export function deleteInjury(id: number, db: Db = getDb()) {
  db.delete(injuries).where(eq(injuries.id, id)).run();
}

export function addPain(injuryId: number, input: PainInput, db: Db = getDb()): PainLog {
  return db
    .insert(painLogs)
    .values({ injuryId, date: input.date, during: input.during ?? null, nextMorning: input.nextMorning ?? null, activityId: input.activityId ?? null, note: input.note ?? null, createdAt: Date.now() })
    .returning()
    .get();
}

export function listPain(injuryId: number, db: Db = getDb()): PainLog[] {
  return db.select().from(painLogs).where(eq(painLogs.injuryId, injuryId)).orderBy(desc(painLogs.date), desc(painLogs.id)).all();
}

export function deletePain(id: number, injuryId: number, db: Db = getDb()) {
  db.delete(painLogs).where(and(eq(painLogs.id, id), eq(painLogs.injuryId, injuryId))).run();
}

export const toRiskActivity = (a: ReturnType<typeof trainingActivities>[number]): RiskActivity => ({
  id: a.id,
  startLocal: a.startLocal,
  sport: a.sport,
  typeKey: a.typeKey,
  distanceM: a.distanceM,
  durationS: a.durationS,
  movingS: a.movingS,
  elevLossM: a.elevLossM,
  avgCadence: a.avgCadence,
  trainingLoad: a.trainingLoad,
  zoneS: a.zoneS,
});

export type InjuryOverview = { injuries: (Injury & { pain: PainLog[] })[]; risk: RiskReport };

// Injuries with their pain logs, and the risk signals against the limits that apply to them.
export function injuryOverview(today: string, db: Db = getDb()): InjuryOverview {
  const all = listInjuries(db);
  const withPain = all.map((i) => ({ ...i, pain: listPain(i.id, db) }));
  const risk = assessRisk({
    activities: trainingActivities(db).map(toRiskActivity),
    injuries: all.map((i) => ({ ...i, side: i.side ?? null })),
    pain: withPain.flatMap((i) => i.pain.map((p) => ({ injuryId: i.id, date: p.date, during: p.during, nextMorning: p.nextMorning }))),
    today,
  });
  return { injuries: withPain, risk };
}

