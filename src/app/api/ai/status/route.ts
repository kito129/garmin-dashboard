import { route } from "@/app/api/_lib/http";
import { getAiStatus } from "@/lib/ai/status";

// Kept apart from /api/status, which waits on live Garmin calls.
export const GET = route(async () => Response.json(await getAiStatus()));
