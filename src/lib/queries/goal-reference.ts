import { getDb, type Db } from "../db";
import { compareGoal, type GoalComparison, type RefActivity, type RefGoal } from "../training/goal-reference";
import { currentFitness } from "./fitness";
import { getGoal } from "./plans";
import { type TrainingActivity, trainingActivities } from "./training";

const toRefActivity = (a: TrainingActivity): RefActivity => ({
  id: a.id,
  name: a.name,
  sport: a.sport,
  startLocal: a.startLocal,
  distanceM: a.distanceM,
  durationS: a.durationS,
  elevGainM: a.elevGainM,
  eventType: a.eventType,
  trainingLoad: a.trainingLoad,
});

// A goal against the earlier edition (or best similar race) it is measured by.
export function goalComparison(goalId: number, today: string, db: Db = getDb()): GoalComparison | null {
  const goal = getGoal(goalId, db);
  if (!goal) return null;
  const refGoal: RefGoal = { ...goal };
  return compareGoal(refGoal, trainingActivities(db).map(toRefActivity), today, currentFitness(today, db).vdot?.value ?? null);
}
