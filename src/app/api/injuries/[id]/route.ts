import { notFound, readBody, requireId, route } from "@/app/api/_lib/http";
import { deleteInjury, getInjury, updateInjury } from "@/lib/queries/injuries";
import { injuryPatch } from "@/lib/contract/injuries";

export const GET = route(async (_request, ctx: RouteContext<"/api/injuries/[id]">) => {
  const injury = getInjury(await requireId(ctx));
  return injury ? Response.json(injury) : notFound("Injury");
});

export const PATCH = route(async (request, ctx: RouteContext<"/api/injuries/[id]">) => {
  const id = await requireId(ctx);
  if (!getInjury(id)) return notFound("Injury");
  const body = await readBody(request, injuryPatch);
  if ("response" in body) return body.response;
  return Response.json(updateInjury(id, body.data));
});

export const DELETE = route(async (_request, ctx: RouteContext<"/api/injuries/[id]">) => {
  const id = await requireId(ctx);
  if (!getInjury(id)) return notFound("Injury");
  deleteInjury(id);
  return new Response(null, { status: 204 });
});
