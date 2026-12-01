import { z } from "zod";
import { notFound, readQuery, requireId, route } from "@/app/api/_lib/http";
import { goalComparison } from "@/lib/queries/goal-reference";
import { DATE_RE, todayLocal } from "@/lib/dates";

// A goal against the race it is measured by. `today` comes from the browser, as for the plan week.
export const GET = route(async (request, ctx: RouteContext<"/api/goals/[id]/comparison">) => {
  const id = await requireId(ctx);
  const query = readQuery(request, z.object({ today: z.string().regex(DATE_RE, "must be YYYY-MM-DD").optional() }));
  const comparison = goalComparison(id, query.today ?? todayLocal());
  return comparison ? Response.json(comparison) : notFound("Goal");
});
