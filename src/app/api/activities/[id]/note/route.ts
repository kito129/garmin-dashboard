import { notFound, readBody, requireId, route } from "@/app/api/_lib/http";
import { noteInput } from "@/lib/contract/activities";
import { activityExists, saveNote } from "@/lib/queries/annotations";

export const PUT = route(async (request, ctx: RouteContext<"/api/activities/[id]/note">) => {
  const id = await requireId(ctx);
  if (!activityExists(id)) return notFound("Activity");
  const body = await readBody(request, noteInput);
  if ("response" in body) return body.response;
  const { text } = body.data;
  saveNote(id, text);
  return Response.json({ text: text.trim() || null });
});

export const DELETE = route(async (_request, ctx: RouteContext<"/api/activities/[id]/note">) => {
  const id = await requireId(ctx);
  if (!activityExists(id)) return notFound("Activity");
  saveNote(id, "");
  return new Response(null, { status: 204 });
});
