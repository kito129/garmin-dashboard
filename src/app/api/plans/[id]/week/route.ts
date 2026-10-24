import type { NextRequest } from "next/server";
import { todayLocal } from "@/lib/dates";
import { idParam, notFound } from "@/lib/http";
import { planWeek } from "@/lib/queries/planning";
import { getPlan } from "@/lib/queries/plans";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

// One Monday-to-Sunday week: planned workouts with the activity that fulfilled each, unplanned
// activities and totals. `today` comes from the browser so "missed" follows its calendar day.
export async function GET(request: NextRequest, ctx: RouteContext<"/api/plans/[id]/week">) {
  const id = idParam((await ctx.params).id) ?? 0;
  if (!getPlan(id)) return notFound("Plan");
  const params = request.nextUrl.searchParams;
  const today = params.get("today") ?? todayLocal();
  const start = params.get("start") ?? today;
  if (!DATE.test(start) || !DATE.test(today)) return Response.json({ error: "Dates must be YYYY-MM-DD" }, { status: 400 });
  return Response.json(planWeek(id, start, today));
}
