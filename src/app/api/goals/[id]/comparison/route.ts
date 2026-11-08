import type { NextRequest } from "next/server";
import { badRequest, notFound, routeId } from "@/app/api/_lib/http";
import { goalComparison } from "@/lib/queries/goal-reference";
import { DATE_RE, todayLocal } from "@/lib/dates";

// A goal against the race it is measured by. `today` comes from the browser, as for the plan week.
export async function GET(request: NextRequest, ctx: RouteContext<"/api/goals/[id]/comparison">) {
  const id = await routeId(ctx);
  const today = request.nextUrl.searchParams.get("today") ?? todayLocal();
  if (!DATE_RE.test(today)) return badRequest("Dates must be YYYY-MM-DD");
  const comparison = goalComparison(id, today);
  return comparison ? Response.json(comparison) : notFound("Goal");
}
