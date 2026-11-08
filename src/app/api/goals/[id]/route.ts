import type { NextRequest } from "next/server";
import { notFound, readBody, routeId } from "@/app/api/_lib/http";
import { deleteGoal, getGoal, updateGoal } from "@/lib/queries/plans";
import { goalPatch } from "@/lib/training/plan-schemas";

export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/goals/[id]">) {
  const id = await routeId(ctx);
  if (!getGoal(id)) return notFound("Goal");
  const body = await readBody(request, goalPatch);
  if ("response" in body) return body.response;
  return Response.json(updateGoal(id, body.data));
}

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/goals/[id]">) {
  const id = await routeId(ctx);
  if (!getGoal(id)) return notFound("Goal");
  deleteGoal(id);
  return Response.json({ deleted: id });
}
