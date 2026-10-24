import type { NextRequest } from "next/server";
import { z } from "zod";
import { aiErrorResponse } from "@/lib/ai/errors";
import { reviewState, startReview } from "@/lib/ai/review";
import { todayLocal } from "@/lib/dates";
import { idParam, notFound, readBody } from "@/lib/http";
import { getPlan } from "@/lib/queries/plans";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// The coach's review of one week (any date in it), with its proposals for the next week.
export async function GET(request: NextRequest, ctx: RouteContext<"/api/plans/[id]/review">) {
  const id = idParam((await ctx.params).id) ?? 0;
  if (!getPlan(id)) return notFound("Plan");
  const week = request.nextUrl.searchParams.get("week") ?? todayLocal();
  if (!DATE.test(week)) return Response.json({ error: "week must be YYYY-MM-DD" }, { status: 400 });
  return Response.json(reviewState(id, week));
}

// Starts the review in the background (a single model call, about a minute with a local model).
export async function POST(request: NextRequest, ctx: RouteContext<"/api/plans/[id]/review">) {
  const id = idParam((await ctx.params).id) ?? 0;
  if (!getPlan(id)) return notFound("Plan");
  const body = await readBody(request, z.object({ weekStart: z.string().regex(DATE) }));
  if ("response" in body) return body.response;
  try {
    const started = await startReview(id, body.data.weekStart);
    if (!started.started) return Response.json({ error: `The coach is busy: ${started.current?.label ?? "another AI job"}`, code: "busy" }, { status: 409 });
    return Response.json({ started: true }, { status: 202 });
  } catch (e) {
    return aiErrorResponse(e);
  }
}
