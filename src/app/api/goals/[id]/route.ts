import { notFound, readBody, requireId, route } from "@/app/api/_lib/http";
import { deleteGoal, getGoal, updateGoal } from "@/lib/queries/plans";
import { goalPatch } from "@/lib/training/plan-schemas";

export const PATCH = route(async (request, ctx: RouteContext<"/api/goals/[id]">) => {
  const id = await requireId(ctx);
  if (!getGoal(id)) return notFound("Goal");
  const body = await readBody(request, goalPatch);
  if ("response" in body) return body.response;
  return Response.json(updateGoal(id, body.data));
});

export const DELETE = route(async (_request, ctx: RouteContext<"/api/goals/[id]">) => {
  const id = await requireId(ctx);
  if (!getGoal(id)) return notFound("Goal");
  deleteGoal(id);
  return Response.json({ deleted: id });
});
