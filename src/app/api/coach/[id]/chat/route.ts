import { createUIMessageStreamResponse, type UIMessage } from "ai";
import type { NextRequest } from "next/server";
import { incomingMessage, streamCoachReply } from "@/lib/ai/chat";
import { aiConfig } from "@/lib/ai/config";
import { aiErrorResponse } from "@/lib/ai/errors";
import { prepareModel } from "@/lib/ai/provider";
import { todayLocal } from "@/lib/dates";
import { badRequest, notFound } from "@/lib/http";
import { getThread } from "@/lib/queries/coach";

// The browser sends only the new question ({ message }); the history is read from the database.
export async function POST(request: NextRequest, ctx: RouteContext<"/api/coach/[id]/chat">) {
  const { id } = await ctx.params;
  const thread = getThread(id);
  if (!thread) return notFound("Conversation");
  const body = await request.json().catch(() => null);
  const parsed = incomingMessage.safeParse(body?.message);
  if (!parsed.success) return badRequest("Send { message } with the question as text");

  const cfg = aiConfig();
  try {
    const prepared = await prepareModel({ require: "tools" }, cfg);
    const stream = await streamCoachReply(thread, parsed.data as UIMessage, {
      prepared,
      numCtx: cfg.numCtx,
      today: todayLocal(),
    });
    return createUIMessageStreamResponse({ stream });
  } catch (e) {
    return aiErrorResponse(e, cfg.model);
  }
}
