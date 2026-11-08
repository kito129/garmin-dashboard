import type { NextRequest } from "next/server";
import { badRequest, notFound, routeId } from "@/app/api/_lib/http";
import { planProjection } from "@/lib/queries/planning";
import { DATE_RE, todayLocal } from "@/lib/dates";

export async function GET(request: NextRequest, ctx: RouteContext<"/api/plans/[id]/projection">) {
  const today = request.nextUrl.searchParams.get("today") ?? todayLocal();
  if (!DATE_RE.test(today)) return badRequest("today must be YYYY-MM-DD");
  const projection = planProjection(await routeId(ctx), today);
  return projection ? Response.json(projection) : notFound("Plan");
}
