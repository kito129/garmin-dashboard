import type { NextRequest } from "next/server";
import { badRequest, notFound, readBody, routeId } from "@/app/api/_lib/http";
import { DATE_RE } from "@/lib/dates";
import { activityExists } from "@/lib/queries/annotations";
import { resolveWorkout } from "@/lib/queries/planning";
import { createWorkout, getPlan, listWorkouts } from "@/lib/queries/plans";
import { workoutInput } from "@/lib/training/plan-schemas";

export async function GET(request: NextRequest, ctx: RouteContext<"/api/plans/[id]/workouts">) {
  const id = await routeId(ctx);
  if (!getPlan(id)) return notFound("Plan");
  const params = request.nextUrl.searchParams;
  const from = params.get("from");
  const to = params.get("to");
  if ((from && !DATE_RE.test(from)) || (to && !DATE_RE.test(to))) return badRequest("Dates must be YYYY-MM-DD");
  return Response.json(listWorkouts(id, { from: from ?? undefined, to: to ?? undefined }));
}

export async function POST(request: NextRequest, ctx: RouteContext<"/api/plans/[id]/workouts">) {
  const id = await routeId(ctx);
  const plan = getPlan(id);
  if (!plan) return notFound("Plan");
  const body = await readBody(request, workoutInput);
  if ("response" in body) return body.response;
  if (body.data.activityId && !activityExists(body.data.activityId)) return notFound("Activity");
  return Response.json(createWorkout(id, resolveWorkout(body.data, plan)), { status: 201 });
}
