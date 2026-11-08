import type { NextRequest } from "next/server";
import { badRequest, notFound, routeId } from "@/app/api/_lib/http";
import { planWeek } from "@/lib/queries/planning";
import { getPlan } from "@/lib/queries/plans";
import { DATE_RE, todayLocal } from "@/lib/dates";

// One Monday-to-Sunday week: planned workouts with the activity that fulfilled each, unplanned
// activities and totals. `today` comes from the browser so "missed" follows its calendar day.
export async function GET(request: NextRequest, ctx: RouteContext<"/api/plans/[id]/week">) {
  const id = await routeId(ctx);
  if (!getPlan(id)) return notFound("Plan");
  const params = request.nextUrl.searchParams;
  const today = params.get("today") ?? todayLocal();
  const start = params.get("start") ?? today;
  if (!DATE_RE.test(start) || !DATE_RE.test(today)) return badRequest("Dates must be YYYY-MM-DD");
  return Response.json(planWeek(id, start, today));
}
