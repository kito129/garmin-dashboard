import { threadKey } from "@/lib/ai/chat";
import { abortRun } from "@/lib/ai/inflight";
import { route } from "@/app/api/_lib/http";

// Stops an answer that is still being written, even one the browser no longer listens to.
export const POST = route(async (_request, ctx: RouteContext<"/api/coach/[id]/stop">) => {
  const { id } = await ctx.params;
  return Response.json({ stopped: abortRun(threadKey(id)) });
});
