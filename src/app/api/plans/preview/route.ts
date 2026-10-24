import { readBody } from "@/lib/http";
import { previewPlan } from "@/lib/queries/plan-builder";
import { getGoal } from "@/lib/queries/plans";
import { buildInput } from "@/lib/training/build-schemas";

// The skeleton a plan would get, without saving anything.
export async function POST(request: Request) {
  const body = await readBody(request, buildInput);
  if ("response" in body) return body.response;
  const { name, goalId, startDate, endDate, inputs } = body.data;
  if (goalId && !getGoal(goalId)) return Response.json({ error: "Goal not found" }, { status: 404 });
  const { skeleton, fitness } = previewPlan({ name, goalId: goalId ?? null, startDate, endDate, inputs });
  return Response.json({ skeleton, vdot: fitness.vdot, paces: fitness.paces, volume: fitness.volume });
}
