import { notFound, requireId, route } from "@/app/api/_lib/http";
import { activityView } from "@/lib/queries/activity-view";

export const GET = route(async (_request, ctx: RouteContext<"/api/activities/[id]">) => {
  const id = await requireId(ctx);
  const view = activityView(id);
  if (!view) return notFound("Activity");
  return Response.json(view);
});
