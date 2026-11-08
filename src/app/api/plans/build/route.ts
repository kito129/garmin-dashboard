import { aiErrorResponse } from "@/lib/ai/errors";
import { startPlanGeneration } from "@/lib/ai/plan-generator";
import { busy, notFound, readBody } from "@/lib/http";
import { createBuiltPlan, fillPlanFromTemplate } from "@/lib/queries/plan-builder";
import { activatePlan, getGoal, getPlan } from "@/lib/queries/plans";
import { buildRequest } from "@/lib/training/build-schemas";

// Creates a plan from the builder's answers and fills it from templates, or starts the AI coach
// writing it in the background from the same skeleton.
export async function POST(request: Request) {
  const body = await readBody(request, buildRequest);
  if ("response" in body) return body.response;
  const { name, goalId, startDate, endDate, inputs, mode, activate } = body.data;
  if (goalId && !getGoal(goalId)) return notFound("Goal");
  const plan = createBuiltPlan({ name, goalId: goalId ?? null, startDate, endDate, inputs }, mode);
  if (mode === "template") fillPlanFromTemplate(plan.id);
  if (activate) activatePlan(plan.id);
  if (mode === "ai") {
    // The plan exists either way; if the coach cannot start, the page offers templates instead.
    try {
      const started = await startPlanGeneration(plan.id);
      if (!started.started)
        return Response.json(
          { ...getPlan(plan.id), warning: `The coach is busy (${started.current?.label}); try again later.` },
          { status: 201 },
        );
    } catch (e) {
      const response = aiErrorResponse(e);
      return Response.json({ ...getPlan(plan.id), warning: (await response.json()).error }, { status: 201 });
    }
  }
  return Response.json(getPlan(plan.id), { status: 201 });
}
