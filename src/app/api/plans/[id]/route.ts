import type { NextRequest } from "next/server";
import { badRequest, notFound, readBody, routeId } from "@/lib/http";
import { activatePlan, archivePlan, deletePlan, getGoal, getPlan, updatePlan } from "@/lib/queries/plans";
import { planPatch } from "@/lib/training/schemas";

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/plans/[id]">) {
  const plan = getPlan(await routeId(ctx));
  return plan ? Response.json(plan) : notFound("Plan");
}

export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/plans/[id]">) {
  const id = await routeId(ctx);
  const plan = getPlan(id);
  if (!plan) return notFound("Plan");
  const body = await readBody(request, planPatch);
  if ("response" in body) return body.response;
  if (body.data.action === "activate") {
    const result = activatePlan(id);
    return result ? Response.json(result) : notFound("Plan");
  }
  if (body.data.action === "archive") {
    const result = archivePlan(id);
    return result ? Response.json(result) : notFound("Plan");
  }
  if (body.data.goalId && !getGoal(body.data.goalId)) return notFound("Goal");
  const next = { ...plan, ...body.data };
  if (next.endDate < next.startDate) return badRequest("The plan must end after it starts");
  return Response.json(updatePlan(id, body.data));
}

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/plans/[id]">) {
  const id = await routeId(ctx);
  if (!getPlan(id)) return notFound("Plan");
  deletePlan(id);
  return Response.json({ deleted: id });
}
