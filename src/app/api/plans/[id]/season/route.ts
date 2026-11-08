import type { NextRequest } from "next/server";
import { z } from "zod";
import { notFound, readBody, routeId } from "@/app/api/_lib/http";
import { convertToSeason } from "@/lib/queries/plan-builder";
import { getGoal, getPlan } from "@/lib/queries/plans";

const body = z.object({ goalIds: z.array(z.number().int()).min(1).max(8) });

// Turns the plan into a season over several goals: weeks up to this one stay, the next ones are rebuilt.
export async function POST(request: NextRequest, ctx: RouteContext<"/api/plans/[id]/season">) {
  const id = await routeId(ctx);
  const plan = getPlan(id);
  if (!plan) return notFound("Plan");
  const parsed = await readBody(request, body);
  if ("response" in parsed) return parsed.response;
  if (parsed.data.goalIds.some((goalId) => !getGoal(goalId))) return notFound("Goal");
  try {
    return Response.json(convertToSeason(id, parsed.data.goalIds));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Could not build the season" }, { status: 400 });
  }
}
