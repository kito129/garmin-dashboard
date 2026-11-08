import type { NextRequest } from "next/server";
import { threadKey } from "@/lib/ai/chat";
import { abortRun, isRunning } from "@/lib/ai/inflight";
import { badRequest, notFound } from "@/app/api/_lib/http";
import { deleteThread, getThread, renameThread } from "@/lib/queries/coach";

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/coach/[id]">) {
  const { id } = await ctx.params;
  const thread = getThread(id);
  if (!thread) return notFound("Conversation");
  return Response.json({ ...thread, answering: isRunning(threadKey(id)) });
}

export async function PATCH(request: NextRequest, ctx: RouteContext<"/api/coach/[id]">) {
  const { id } = await ctx.params;
  if (!getThread(id)) return notFound("Conversation");
  const body = await request.json().catch(() => null);
  if (typeof body?.title !== "string") return badRequest("Send { title }");
  renameThread(id, body.title);
  return Response.json(getThread(id));
}

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/coach/[id]">) {
  const { id } = await ctx.params;
  abortRun(threadKey(id));
  deleteThread(id);
  return Response.json({ deleted: id });
}
