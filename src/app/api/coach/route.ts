import { notFound } from "@/app/api/_lib/http";
import { activityExists } from "@/lib/queries/annotations";
import { createThread, listThreads } from "@/lib/queries/coach";

export async function GET() {
  return Response.json(listThreads());
}

// Starts a conversation, optionally about one activity: { context: { activityId } }.
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const activityId = body?.context?.activityId;
  if (activityId !== undefined && (!Number.isInteger(activityId) || !activityExists(activityId))) {
    return notFound("Activity");
  }
  const thread = createThread(activityId ? { activityId } : {});
  return Response.json(thread, { status: 201 });
}
