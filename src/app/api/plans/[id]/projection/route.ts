import { z } from "zod";
import { notFound, readQuery, requireId, route } from "@/app/api/_lib/http";
import { planProjection } from "@/lib/queries/planning";
import { DATE_RE, todayLocal } from "@/lib/dates";

export const GET = route(async (request, ctx: RouteContext<"/api/plans/[id]/projection">) => {
  const id = await requireId(ctx);
  const query = readQuery(request, z.object({ today: z.string().regex(DATE_RE, "must be YYYY-MM-DD").optional() }));
  const projection = planProjection(id, query.today ?? todayLocal());
  return projection ? Response.json(projection) : notFound("Plan");
});
