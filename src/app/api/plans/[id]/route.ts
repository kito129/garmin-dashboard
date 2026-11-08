import { badRequest, notFound, readBody, requireId, route } from "@/app/api/_lib/http";
import { deletePlan, getGoal, getPlan, updatePlan } from "@/lib/queries/plans";
import { planPatch } from "@/lib/training/plan-schemas";

export const GET = route(async (_request, ctx: RouteContext<"/api/plans/[id]">) => {
  const plan = getPlan(await requireId(ctx));
  return plan ? Response.json(plan) : notFound("Plan");
});

export const PATCH = route(async (request, ctx: RouteContext<"/api/plans/[id]">) => {
  const id = await requireId(ctx);
  const plan = getPlan(id);
  if (!plan) return notFound("Plan");
  const body = await readBody(request, planPatch);
  if ("response" in body) return body.response;
  if (body.data.goalId && !getGoal(body.data.goalId)) return notFound("Goal");
  const next = { ...plan, ...body.data };
  if (next.endDate < next.startDate) return badRequest("The plan must end after it starts");
  return Response.json(updatePlan(id, body.data));
});

export const DELETE = route(async (_request, ctx: RouteContext<"/api/plans/[id]">) => {
  const id = await requireId(ctx);
  if (!getPlan(id)) return notFound("Plan");
  deletePlan(id);
  return Response.json({ deleted: id });
});
