import { threadKey } from "@/lib/ai/chat";
import { abortRun, isRunning } from "@/lib/ai/inflight";
import { notFound, readBody, route } from "@/app/api/_lib/http";
import { threadRename } from "@/lib/contract/coach";
import { deleteThread, getThread, renameThread } from "@/lib/queries/coach";

export const GET = route(async (_request, ctx: RouteContext<"/api/coach/[id]">) => {
  const { id } = await ctx.params;
  const thread = getThread(id);
  if (!thread) return notFound("Conversation");
  return Response.json({ ...thread, answering: isRunning(threadKey(id)) });
});

export const PATCH = route(async (request, ctx: RouteContext<"/api/coach/[id]">) => {
  const { id } = await ctx.params;
  if (!getThread(id)) return notFound("Conversation");
  const body = await readBody(request, threadRename);
  if ("response" in body) return body.response;
  renameThread(id, body.data.title);
  return Response.json(getThread(id));
});

export const DELETE = route(async (_request, ctx: RouteContext<"/api/coach/[id]">) => {
  const { id } = await ctx.params;
  abortRun(threadKey(id));
  deleteThread(id);
  return new Response(null, { status: 204 });
});
