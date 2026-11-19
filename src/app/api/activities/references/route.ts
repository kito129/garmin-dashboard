import { z } from "zod";
import { readQuery, route } from "@/app/api/_lib/http";
import { DATE, GOAL_SPORTS } from "@/lib/contract/plans";
import { referenceChoices } from "@/lib/queries/activities";

// The encoding is documented on ReferenceChoicesParams in lib/contract/activities.ts.
export const GET = route(async (request) => {
  const params = readQuery(
    request,
    z.object({
      sport: z.enum(GOAL_SPORTS),
      distanceKm: z.coerce.number().optional(),
      before: DATE.optional(),
      includeId: z.coerce.number().int().positive().optional(),
    }),
  );
  return Response.json(referenceChoices(params));
});
