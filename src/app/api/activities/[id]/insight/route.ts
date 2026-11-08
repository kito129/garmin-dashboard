import { createUIMessageStreamResponse } from "ai";
import { aiConfig } from "@/lib/ai/config";
import { activityInsightState, streamActivityFeedback } from "@/lib/ai/feedback";
import { prepareModel } from "@/lib/ai/provider";
import { aiErrorResponse, notFound, requireId, route } from "@/app/api/_lib/http";
import { listActivities } from "@/lib/queries/activities";
import { getActivityDetail } from "@/lib/queries/activity-detail";
import { deleteInsight } from "@/lib/queries/insights";

export const GET = route(async (_request, ctx: RouteContext<"/api/activities/[id]/insight">) => {
  const detail = getActivityDetail(await requireId(ctx));
  if (!detail) return notFound("Activity");
  return Response.json(activityInsightState(detail, { all: listActivities(), language: aiConfig().language }));
});

// Streams new feedback from the configured model and saves it when complete.
export const POST = route(async (_request, ctx: RouteContext<"/api/activities/[id]/insight">) => {
  const detail = getActivityDetail(await requireId(ctx));
  if (!detail) return notFound("Activity");
  const cfg = aiConfig();
  try {
    const prepared = await prepareModel({}, cfg);
    const stream = streamActivityFeedback(detail, { all: listActivities(), language: cfg.language, prepared, cfg });
    return createUIMessageStreamResponse({ stream });
  } catch (e) {
    return aiErrorResponse(e, cfg.model);
  }
});

export const DELETE = route(async (_request, ctx: RouteContext<"/api/activities/[id]/insight">) => {
  deleteInsight("activity", String(await requireId(ctx)));
  return Response.json({ insight: null, stale: false });
});
