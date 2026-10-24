import type { NextRequest } from "next/server";
import { threadKey } from "@/lib/ai/chat";
import { abortRun } from "@/lib/ai/inflight";

// Stops an answer that is still being written, even one the browser no longer listens to.
export async function POST(_request: NextRequest, ctx: RouteContext<"/api/coach/[id]/stop">) {
  const { id } = await ctx.params;
  return Response.json({ stopped: abortRun(threadKey(id)) });
}
