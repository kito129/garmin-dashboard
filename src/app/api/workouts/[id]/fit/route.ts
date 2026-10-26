import type { NextRequest } from "next/server";
import { download, idParam, notFound } from "@/lib/http";
import { planIsTrail } from "@/lib/queries/plan-builder";
import { getPlan, getWorkout } from "@/lib/queries/plans";
import { encodeWorkout, workoutFileName } from "@/lib/training/fit-export";

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/workouts/[id]/fit">) {
  const w = getWorkout(idParam((await ctx.params).id) ?? 0);
  if (!w) return notFound("Workout");
  const bytes = encodeWorkout(w, { trail: planIsTrail(getPlan(w.planId)) });
  if (!bytes) return Response.json({ error: `A watch cannot follow a ${w.sport} workout` }, { status: 422 });
  return download(bytes, workoutFileName(w), "application/vnd.ant.fit");
}
