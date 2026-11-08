import { z } from "zod";
import { notFound, readBody, route } from "@/app/api/_lib/http";
import { activityExists } from "@/lib/queries/annotations";
import { createThread, listThreads } from "@/lib/queries/coach";

// A missing or unreadable body starts a conversation without context.
const startBody = z.object({ context: z.object({ activityId: z.number().int() }).optional() }).default({});

export const GET = route(async () => Response.json(listThreads()));

// Starts a conversation, optionally about one activity: { context: { activityId } }.
export const POST = route(async (request) => {
  const body = await readBody(request, startBody);
  if ("response" in body) return body.response;
  const activityId = body.data.context?.activityId;
  if (activityId !== undefined && !activityExists(activityId)) return notFound("Activity");
  const thread = createThread(activityId ? { activityId } : {});
  return Response.json(thread, { status: 201 });
});
