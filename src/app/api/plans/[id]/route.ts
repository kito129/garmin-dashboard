import type { NextRequest } from "next/server";
import { idParam, notFound, readBody } from "@/lib/http";
import { deletePlan, getGoal, getPlan, updatePlan } from "@/lib/queries/plans";
import { planPatch } from "@/lib/training/plan-schemas";

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/plans/[id]">) {
  const plan = getPlan(idParam((await ctx.params).id) ?? 0);
  return plan ? Response.json(plan) : notFound("Plan");
}

export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/plans/[id]">) {
  const id = idParam((await ctx.params).id) ?? 0;
  const plan = getPlan(id);
  if (!plan) return notFound("Plan");
  const body = await readBody(request, planPatch);
  if ("response" in body) return body.response;
  if (body.data.goalId && !getGoal(body.data.goalId)) return notFound("Goal");
  const next = { ...plan, ...body.data };
  if (next.endDate < next.startDate) return Response.json({ error: "The plan must end after it starts" }, { status: 400 });
  return Response.json(updatePlan(id, body.data));
}

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/plans/[id]">) {
  const id = idParam((await ctx.params).id) ?? 0;
  if (!getPlan(id)) return notFound("Plan");
  deletePlan(id);
  return Response.json({ deleted: id });
}
