import type { NextRequest } from "next/server";
import { threadKey } from "@/lib/ai/chat";
import { abortRun, isRunning } from "@/lib/ai/inflight";
import { deleteThread, getThread, renameThread } from "@/lib/queries/coach";

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/coach/[id]">) {
  const { id } = await ctx.params;
  const thread = getThread(id);
  if (!thread) return Response.json({ error: "Conversation not found" }, { status: 404 });
  return Response.json({ ...thread, answering: isRunning(threadKey(id)) });
}

export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/coach/[id]">) {
  const { id } = await ctx.params;
  if (!getThread(id)) return Response.json({ error: "Conversation not found" }, { status: 404 });
  const body = await request.json().catch(() => null);
  if (typeof body?.title !== "string") return Response.json({ error: "Send { title }" }, { status: 400 });
  renameThread(id, body.title);
  return Response.json(getThread(id));
}

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/coach/[id]">) {
  const { id } = await ctx.params;
  abortRun(threadKey(id));
  deleteThread(id);
  return Response.json({ deleted: id });
}
