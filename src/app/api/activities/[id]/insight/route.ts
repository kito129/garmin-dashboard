import { createUIMessageStreamResponse } from "ai";
import type { NextRequest } from "next/server";
import { aiConfig } from "@/lib/ai/config";
import { aiErrorResponse } from "@/lib/ai/errors";
import { activityInsightState, streamActivityFeedback } from "@/lib/ai/feedback";
import { prepareModel } from "@/lib/ai/provider";
import { notFound } from "@/lib/http";
import { listActivities } from "@/lib/queries/activities";
import { getActivityDetail } from "@/lib/queries/activity-detail";
import { deleteInsight } from "@/lib/queries/insights";

export async function GET(_request: NextRequest, ctx: RouteContext<"/api/activities/[id]/insight">) {
  const detail = getActivityDetail(Number((await ctx.params).id));
  if (!detail) return notFound("Activity");
  return Response.json(activityInsightState(detail, { all: listActivities(), language: aiConfig().language }));
}

// Streams new feedback from the configured model and saves it when complete.
export async function POST(_request: NextRequest, ctx: RouteContext<"/api/activities/[id]/insight">) {
  const detail = getActivityDetail(Number((await ctx.params).id));
  if (!detail) return notFound("Activity");
  const cfg = aiConfig();
  try {
    const prepared = await prepareModel({}, cfg);
    const stream = streamActivityFeedback(detail, { all: listActivities(), language: cfg.language, prepared, cfg });
    return createUIMessageStreamResponse({ stream });
  } catch (e) {
    return aiErrorResponse(e, cfg.model);
  }
}

export async function DELETE(_request: NextRequest, ctx: RouteContext<"/api/activities/[id]/insight">) {
  const id = Number((await ctx.params).id);
  deleteInsight("activity", String(id));
  return Response.json({ insight: null, stale: false });
}
