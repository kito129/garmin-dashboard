import { addDays, todayLocal } from "../dates";
import { getDb, type Db } from "../db";
import { type FitnessSnapshot, fitnessSnapshot, type ManualVdot } from "../training/fitness";
import { healthRange } from "./health";
import { getSetting } from "./settings";
import { latestWatchZones, trainingActivities } from "./training";

export function currentFitness(today: string = todayLocal(), db: Db = getDb()): FitnessSnapshot {
  return fitnessSnapshot(
    {
      activities: trainingActivities(db),
      health: healthRange(addDays(today, -34), today, db),
      zones: latestWatchZones("running", db),
      manualVdot: getSetting<ManualVdot>("training.vdot", db),
    },
    today,
  );
}
