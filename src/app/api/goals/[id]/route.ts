import type { NextRequest } from "next/server";
import { idParam, notFound, readBody } from "@/lib/http";
import { deleteGoal, getGoal, updateGoal } from "@/lib/queries/plans";
import { goalPatch } from "@/lib/training/plan-schemas";

export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/goals/[id]">) {
  const id = idParam((await ctx.params).id) ?? 0;
  if (!getGoal(id)) return notFound("Goal");
  const body = await readBody(request, goalPatch);
  if ("response" in body) return body.response;
  return Response.json(updateGoal(id, body.data));
}

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/goals/[id]">) {
  const id = idParam((await ctx.params).id) ?? 0;
  if (!getGoal(id)) return notFound("Goal");
  deleteGoal(id);
  return Response.json({ deleted: id });
}
