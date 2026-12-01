import { download, notFound, requireId, route } from "@/app/api/_lib/http";
import { planIsTrail } from "@/lib/queries/plan-builder";
import { getPlan, getWorkout } from "@/lib/queries/plans";
import { encodeWorkout, workoutFileName } from "@/lib/training/fit-export";

export const GET = route(async (_request, ctx: RouteContext<"/api/workouts/[id]/fit">) => {
  const w = getWorkout(await requireId(ctx));
  if (!w) return notFound("Workout");
  const bytes = encodeWorkout(w, { trail: planIsTrail(getPlan(w.planId)) });
  if (!bytes) return Response.json({ error: `A watch cannot follow a ${w.sport} workout` }, { status: 422 });
  return download(bytes, workoutFileName(w), "application/vnd.ant.fit");
});
