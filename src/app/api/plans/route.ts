import { notFound, readBody, route } from "@/app/api/_lib/http";
import { planningOverview } from "@/lib/queries/planning";
import { activatePlan, createPlan, getGoal } from "@/lib/queries/plans";
import { planCreate } from "@/lib/contract/plans";

// The active plan, every plan and every goal.
export const GET = route(async () => Response.json(planningOverview()));

export const POST = route(async (request) => {
  const body = await readBody(request, planCreate);
  if ("response" in body) return body.response;
  const { activate, ...input } = body.data;
  if (input.goalId && !getGoal(input.goalId)) return notFound("Goal");
  const plan = createPlan(input);
  return Response.json(activate ? activatePlan(plan.id) : plan, { status: 201 });
});
