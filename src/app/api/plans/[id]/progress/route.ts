import { z } from "zod";
import { notFound, readQuery, requireId, route } from "@/app/api/_lib/http";
import { DATE } from "@/lib/contract/plans";
import { todayLocal } from "@/lib/dates";
import { planProgress } from "@/lib/queries/analysis";

export const GET = route(async (request, ctx: RouteContext<"/api/plans/[id]/progress">) => {
  const id = await requireId(ctx);
  const query = readQuery(
    request,
    z.object({
      today: DATE.optional(),
      excludeShort: z
        .enum(["true", "false"])
        .default("true")
        .transform((v) => v === "true"),
    }),
  );
  const progress = planProgress(id, query.today ?? todayLocal(), query.excludeShort);
  return progress ? Response.json(progress) : notFound("Plan");
});
