import type { NextRequest } from "next/server";
import { todayLocal } from "@/lib/dates";
import { idParam, notFound } from "@/lib/http";
import { planSummary } from "@/lib/queries/planning";

export async function GET(request: NextRequest, ctx: RouteContext<"/api/plans/[id]/summary">) {
  const today = request.nextUrl.searchParams.get("today") ?? todayLocal();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return Response.json({ error: "today must be YYYY-MM-DD" }, { status: 400 });
  const summary = planSummary(idParam((await ctx.params).id) ?? 0, today);
  return summary ? Response.json(summary) : notFound("Plan");
}
