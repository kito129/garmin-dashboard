import type { NextRequest } from "next/server";
import { notFound, readBody, routeId } from "@/lib/http";
import { activityExists } from "@/lib/queries/annotations";
import { resolveWorkout } from "@/lib/queries/planning";
import { deleteWorkout, getPlan, getWorkout, updateWorkout } from "@/lib/queries/plans";
import { workoutPatch } from "@/lib/training/plan-schemas";

export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/workouts/[id]">) {
  const id = await routeId(ctx);
  const workout = getWorkout(id);
  if (!workout) return notFound("Workout");
  const body = await readBody(request, workoutPatch);
  if ("response" in body) return body.response;
  if (body.data.activityId && !activityExists(body.data.activityId)) return notFound("Activity");
  return Response.json(updateWorkout(id, resolveWorkout(body.data, getPlan(workout.planId))));
}

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/workouts/[id]">) {
  const id = await routeId(ctx);
  if (!getWorkout(id)) return notFound("Workout");
  deleteWorkout(id);
  return Response.json({ deleted: id });
}
