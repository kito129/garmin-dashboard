import { notFound, readBody, requireId, route } from "@/app/api/_lib/http";
import { noteInput } from "@/lib/contract/activities";
import { activityExists, MAX_NOTE_LENGTH, saveNote } from "@/lib/queries/annotations";

export const PUT = route(async (request, ctx: RouteContext<"/api/activities/[id]/note">) => {
  const id = await requireId(ctx);
  if (!activityExists(id)) return notFound("Activity");
  const body = await readBody(request, noteInput);
  if ("response" in body) return body.response;
  const { text } = body.data;
  if (text.length > MAX_NOTE_LENGTH) {
    return Response.json({ error: `Notes are limited to ${MAX_NOTE_LENGTH} characters` }, { status: 413 });
  }
  saveNote(id, text);
  return Response.json({ text: text.trim() || null });
});

export const DELETE = route(async (_request, ctx: RouteContext<"/api/activities/[id]/note">) => {
  const id = await requireId(ctx);
  if (!activityExists(id)) return notFound("Activity");
  saveNote(id, "");
  return new Response(null, { status: 204 });
});
