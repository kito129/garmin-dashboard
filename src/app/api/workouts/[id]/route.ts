import { notFound, readBody, requireId, route } from "@/app/api/_lib/http";
import { activityExists } from "@/lib/queries/annotations";
import { resolveWorkout } from "@/lib/queries/planning";
import { deleteWorkout, getPlan, getWorkout, unlinkActivity, updateWorkout } from "@/lib/queries/plans";
import { workoutPatch } from "@/lib/training/plan-schemas";

export const PATCH = route(async (request, ctx: RouteContext<"/api/workouts/[id]">) => {
  const id = await requireId(ctx);
  const workout = getWorkout(id);
  if (!workout) return notFound("Workout");
  const body = await readBody(request, workoutPatch);
  if ("response" in body) return body.response;
  const { excludeActivityId, ...patch } = body.data;
  if (patch.activityId && !activityExists(patch.activityId)) return notFound("Activity");
  if (excludeActivityId) {
    if (!activityExists(excludeActivityId)) return notFound("Activity");
    const unlinked = unlinkActivity(id, excludeActivityId);
    if (!Object.keys(patch).length) return Response.json(unlinked);
  }
  return Response.json(updateWorkout(id, resolveWorkout(patch, getPlan(workout.planId))));
});

export const DELETE = route(async (_request, ctx: RouteContext<"/api/workouts/[id]">) => {
  const id = await requireId(ctx);
  if (!getWorkout(id)) return notFound("Workout");
  deleteWorkout(id);
  return Response.json({ deleted: id });
});
