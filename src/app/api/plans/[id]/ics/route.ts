import { download, notFound, requireId, route } from "@/app/api/_lib/http";
import { getGoal, getPlan, listWorkouts } from "@/lib/queries/plans";
import { planCalendar } from "@/lib/training/ics";

// A download rather than a subscription URL: calendar apps cannot get past the dashboard password.
export const GET = route(async (_request, ctx: RouteContext<"/api/plans/[id]/ics">) => {
  const id = await requireId(ctx);
  const plan = getPlan(id);
  if (!plan) return notFound("Plan");
  const workouts = listWorkouts(id).filter((w) => w.status !== "skipped");
  const goal = plan.goalId ? getGoal(plan.goalId) : null;
  const name = `RRC-${
    plan.name
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "plan"
  }.ics`;
  return download(planCalendar(plan, workouts, goal), name, "text/calendar; charset=utf-8");
});
