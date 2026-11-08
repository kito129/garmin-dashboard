import { z } from "zod";
import { reviewState, startReview } from "@/lib/ai/review";
import { aiErrorResponse, busy, notFound, readBody, readQuery, requireId, route } from "@/app/api/_lib/http";
import { reviewStart } from "@/lib/contract/plans";
import { getPlan } from "@/lib/queries/plans";
import { DATE_RE, todayLocal } from "@/lib/dates";

// The coach's review of one week (any date in it), with its proposals for the next week.
export const GET = route(async (request, ctx: RouteContext<"/api/plans/[id]/review">) => {
  const id = await requireId(ctx);
  if (!getPlan(id)) return notFound("Plan");
  const query = readQuery(request, z.object({ week: z.string().regex(DATE_RE, "must be YYYY-MM-DD").optional() }));
  return Response.json(reviewState(id, query.week ?? todayLocal()));
});

// Starts the review in the background (a single model call, about a minute with a local model).
export const POST = route(async (request, ctx: RouteContext<"/api/plans/[id]/review">) => {
  const id = await requireId(ctx);
  if (!getPlan(id)) return notFound("Plan");
  const body = await readBody(request, reviewStart);
  if ("response" in body) return body.response;
  try {
    const started = await startReview(id, body.data.weekStart);
    if (!started.started) return busy(started.current?.label);
    return Response.json({ started: true }, { status: 202 });
  } catch (e) {
    return aiErrorResponse(e);
  }
});
