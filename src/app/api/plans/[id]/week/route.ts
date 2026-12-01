import { z } from "zod";
import { notFound, readQuery, requireId, route } from "@/app/api/_lib/http";
import { planWeek } from "@/lib/queries/planning";
import { getPlan } from "@/lib/queries/plans";
import { DATE_RE, todayLocal } from "@/lib/dates";

const date = z.string().regex(DATE_RE, "must be YYYY-MM-DD").optional();

// One Monday-to-Sunday week: planned workouts with the activity that fulfilled each, unplanned
// activities and totals. `today` comes from the browser so "missed" follows its calendar day.
export const GET = route(async (request, ctx: RouteContext<"/api/plans/[id]/week">) => {
  const id = await requireId(ctx);
  if (!getPlan(id)) return notFound("Plan");
  const query = readQuery(request, z.object({ today: date, start: date }));
  const today = query.today ?? todayLocal();
  return Response.json(planWeek(id, query.start ?? today, today));
});
