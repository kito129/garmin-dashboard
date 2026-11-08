import type { NextRequest } from "next/server";
import { z } from "zod";
import { reviewState, startReview } from "@/lib/ai/review";
import { aiErrorResponse, badRequest, busy, notFound, readBody, routeId } from "@/app/api/_lib/http";
import { getPlan } from "@/lib/queries/plans";
import { DATE_RE, todayLocal } from "@/lib/dates";

// The coach's review of one week (any date in it), with its proposals for the next week.
export async function GET(request: NextRequest, ctx: RouteContext<"/api/plans/[id]/review">) {
  const id = await routeId(ctx);
  if (!getPlan(id)) return notFound("Plan");
  const week = request.nextUrl.searchParams.get("week") ?? todayLocal();
  if (!DATE_RE.test(week)) return badRequest("week must be YYYY-MM-DD");
  return Response.json(reviewState(id, week));
}

// Starts the review in the background (a single model call, about a minute with a local model).
export async function POST(request: NextRequest, ctx: RouteContext<"/api/plans/[id]/review">) {
  const id = await routeId(ctx);
  if (!getPlan(id)) return notFound("Plan");
  const body = await readBody(request, z.object({ weekStart: z.string().regex(DATE_RE) }));
  if ("response" in body) return body.response;
  try {
    const started = await startReview(id, body.data.weekStart);
    if (!started.started) return busy(started.current?.label);
    return Response.json({ started: true }, { status: 202 });
  } catch (e) {
    return aiErrorResponse(e);
  }
}
