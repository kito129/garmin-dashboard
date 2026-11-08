import type { NextRequest } from "next/server";
import { notFound, readBody, routeId } from "@/app/api/_lib/http";
import { deleteInjury, getInjury, updateInjury } from "@/lib/queries/injuries";
import { injuryPatch } from "@/lib/training/injury-schemas";

export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/injuries/[id]">) {
  const id = await routeId(ctx);
  if (!getInjury(id)) return notFound("Injury");
  const body = await readBody(request, injuryPatch);
  if ("response" in body) return body.response;
  return Response.json(updateInjury(id, body.data));
}

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/injuries/[id]">) {
  const id = await routeId(ctx);
  if (!getInjury(id)) return notFound("Injury");
  deleteInjury(id);
  return Response.json({ deleted: id });
}
