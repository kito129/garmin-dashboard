import { readBody } from "@/lib/http";
import { createBuiltPlan, fillPlanFromTemplate } from "@/lib/queries/plan-builder";
import { activatePlan, getGoal, getPlan } from "@/lib/queries/plans";
import { buildRequest } from "@/lib/training/build-schemas";

// Creates a plan from the builder's answers and fills it from templates. The AI mode starts from
// the same skeleton; its generation job is started separately.
export async function POST(request: Request) {
  const body = await readBody(request, buildRequest);
  if ("response" in body) return body.response;
  const { name, goalId, startDate, endDate, inputs, mode, activate } = body.data;
  if (goalId && !getGoal(goalId)) return Response.json({ error: "Goal not found" }, { status: 404 });
  const plan = createBuiltPlan({ name, goalId: goalId ?? null, startDate, endDate, inputs }, mode);
  if (mode === "template") fillPlanFromTemplate(plan.id);
  if (activate) activatePlan(plan.id);
  return Response.json(getPlan(plan.id), { status: 201 });
}
