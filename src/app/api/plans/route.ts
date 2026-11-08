import { z } from "zod";
import { notFound, readBody } from "@/app/api/_lib/http";
import { planningOverview } from "@/lib/queries/planning";
import { activatePlan, createPlan, getGoal } from "@/lib/queries/plans";
import { planInput } from "@/lib/training/plan-schemas";

// The active plan, every plan and every goal.
export async function GET() {
  return Response.json(planningOverview());
}

export async function POST(request: Request) {
  const body = await readBody(request, planInput.and(z.object({ activate: z.boolean().optional() })));
  if ("response" in body) return body.response;
  const { activate, ...input } = body.data;
  if (input.goalId && !getGoal(input.goalId)) return notFound("Goal");
  const plan = createPlan(input);
  return Response.json(activate ? activatePlan(plan.id) : plan, { status: 201 });
}
