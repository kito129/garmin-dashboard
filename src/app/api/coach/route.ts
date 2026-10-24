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
    return Response.json({ error: "Activity not found" }, { status: 404 });
  }
  const thread = createThread(activityId ? { activityId } : {});
  return Response.json(thread, { status: 201 });
}
