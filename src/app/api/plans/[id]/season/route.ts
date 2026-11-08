import { notFound, readBody, requireId, route } from "@/app/api/_lib/http";
import { seasonInput } from "@/lib/contract/plans";
import { convertToSeason } from "@/lib/queries/plan-builder";
import { getGoal, getPlan } from "@/lib/queries/plans";

// Turns the plan into a season over several goals: weeks up to this one stay, the next ones are rebuilt.
export const POST = route(async (request, ctx: RouteContext<"/api/plans/[id]/season">) => {
  const id = await requireId(ctx);
  const plan = getPlan(id);
  if (!plan) return notFound("Plan");
  const parsed = await readBody(request, seasonInput);
  if ("response" in parsed) return parsed.response;
  if (parsed.data.goalIds.some((goalId) => !getGoal(goalId))) return notFound("Goal");
  try {
    return Response.json(convertToSeason(id, parsed.data.goalIds));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Could not build the season" }, { status: 400 });
  }
});
