import type { NextRequest } from "next/server";
import { idParam, notFound, readBody } from "@/lib/http";
import { activityExists } from "@/lib/queries/annotations";
import { resolveWorkout } from "@/lib/queries/planning";
import { createWorkout, getPlan, listWorkouts } from "@/lib/queries/plans";
import { workoutInput } from "@/lib/training/plan-schemas";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: NextRequest, ctx: RouteContext<"/api/plans/[id]/workouts">) {
  const id = idParam((await ctx.params).id) ?? 0;
  if (!getPlan(id)) return notFound("Plan");
  const params = request.nextUrl.searchParams;
  const from = params.get("from");
  const to = params.get("to");
  if ((from && !DATE.test(from)) || (to && !DATE.test(to))) return Response.json({ error: "Dates must be YYYY-MM-DD" }, { status: 400 });
  return Response.json(listWorkouts(id, { from: from ?? undefined, to: to ?? undefined }));
}

export async function POST(request: NextRequest, ctx: RouteContext<"/api/plans/[id]/workouts">) {
  const id = idParam((await ctx.params).id) ?? 0;
  const plan = getPlan(id);
  if (!plan) return notFound("Plan");
  const body = await readBody(request, workoutInput);
  if ("response" in body) return body.response;
  if (body.data.activityId && !activityExists(body.data.activityId)) return notFound("Activity");
  return Response.json(createWorkout(id, resolveWorkout(body.data, plan)), { status: 201 });
}
