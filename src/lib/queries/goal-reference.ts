import { getDb, type Db } from "../db";
import { compareGoal, type GoalComparison } from "../training/goal-reference";
import { currentFitness } from "./fitness";
import { getGoal } from "./plans";
import { trainingActivities } from "./training";

// A goal against the earlier edition (or best similar race) it is measured by.
export function goalComparison(goalId: number, today: string, db: Db = getDb()): GoalComparison | null {
  const goal = getGoal(goalId, db);
  if (!goal) return null;
  return compareGoal(goal, trainingActivities(db), today, currentFitness(today, db).vdot?.value ?? null);
}
