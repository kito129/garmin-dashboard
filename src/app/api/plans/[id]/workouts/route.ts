import { z } from "zod";
import { notFound, readBody, readQuery, requireId, route } from "@/app/api/_lib/http";
import { DATE_RE } from "@/lib/dates";
import { activityExists } from "@/lib/queries/annotations";
import { resolveWorkout } from "@/lib/queries/planning";
import { createWorkout, getPlan, listWorkouts } from "@/lib/queries/plans";
import { workoutInput } from "@/lib/training/plan-schemas";

const date = z.string().regex(DATE_RE, "must be YYYY-MM-DD").optional();

export const GET = route(async (request, ctx: RouteContext<"/api/plans/[id]/workouts">) => {
  const id = await requireId(ctx);
  if (!getPlan(id)) return notFound("Plan");
  const { from, to } = readQuery(request, z.object({ from: date, to: date }));
  return Response.json(listWorkouts(id, { from, to }));
});

export const POST = route(async (request, ctx: RouteContext<"/api/plans/[id]/workouts">) => {
  const id = await requireId(ctx);
  const plan = getPlan(id);
  if (!plan) return notFound("Plan");
  const body = await readBody(request, workoutInput);
  if ("response" in body) return body.response;
  if (body.data.activityId && !activityExists(body.data.activityId)) return notFound("Activity");
  return Response.json(createWorkout(id, resolveWorkout(body.data, plan)), { status: 201 });
});
