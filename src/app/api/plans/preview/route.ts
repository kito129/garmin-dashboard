import { notFound, readBody, route } from "@/app/api/_lib/http";
import { previewPlan } from "@/lib/queries/plan-builder";
import { getGoal } from "@/lib/queries/plans";
import { buildInput } from "@/lib/training/build-schemas";

// The skeleton a plan would get, without saving anything.
export const POST = route(async (request) => {
  const body = await readBody(request, buildInput);
  if ("response" in body) return body.response;
  const { name, goalId, startDate, endDate, inputs } = body.data;
  if (goalId && !getGoal(goalId)) return notFound("Goal");
  const { skeleton, fitness } = previewPlan({ name, goalId: goalId ?? null, startDate, endDate, inputs });
  return Response.json({ skeleton, vdot: fitness.vdot, paces: fitness.paces, volume: fitness.volume });
});
