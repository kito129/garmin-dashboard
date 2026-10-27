import type { NextRequest } from "next/server";
import { todayLocal } from "@/lib/dates";
import { badRequest, DATE_RE, notFound, routeId } from "@/lib/http";
import { planSummary } from "@/lib/queries/planning";

export async function GET(request: NextRequest, ctx: RouteContext<"/api/plans/[id]/summary">) {
  const today = request.nextUrl.searchParams.get("today") ?? todayLocal();
  if (!DATE_RE.test(today)) return badRequest("today must be YYYY-MM-DD");
  const summary = planSummary(await routeId(ctx), today);
  return summary ? Response.json(summary) : notFound("Plan");
}
