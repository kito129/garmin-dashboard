import type { NextRequest } from "next/server";
import { activityExists, MAX_NOTE_LENGTH, saveNote } from "@/lib/queries/annotations";

export async function PUT(request: NextRequest, ctx: RouteContext<"/api/activities/[id]/note">) {
  const id = Number((await ctx.params).id);
  if (!activityExists(id)) return Response.json({ error: "Activity not found" }, { status: 404 });
  const body = await request.json().catch(() => null);
  if (typeof body?.text !== "string") return Response.json({ error: "Send { text }" }, { status: 400 });
  if (body.text.length > MAX_NOTE_LENGTH) {
    return Response.json({ error: `Notes are limited to ${MAX_NOTE_LENGTH} characters` }, { status: 413 });
  }
  saveNote(id, body.text);
  return Response.json({ text: body.text.trim() || null });
}

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/activities/[id]/note">) {
  const id = Number((await ctx.params).id);
  if (!activityExists(id)) return Response.json({ error: "Activity not found" }, { status: 404 });
  saveNote(id, "");
  return Response.json({ text: null });
}
