import { getAiStatus } from "@/lib/ai/status";

// Kept apart from /api/status, which waits on live Garmin calls.
export async function GET() {
  return Response.json(await getAiStatus());
}
