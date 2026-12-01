import { z } from "zod";
import { readQuery, route } from "@/app/api/_lib/http";
import { SEARCH_TEXT_MAX } from "@/lib/contract/activities";
import { DATE } from "@/lib/contract/plans";
import { SPORTS } from "@/lib/metrics/sport";
import { searchActivities } from "@/lib/queries/activities";

// The encoding is documented on ActivitySearchResult in lib/contract/activities.ts.
const sports = z
  .string()
  .transform((s) => s.split(",").filter(Boolean))
  .pipe(z.array(z.enum(SPORTS)));
const limit = z.union([z.literal("none").transform(() => null), z.string().regex(/^\d+$/).transform(Number)]);

export const GET = route(async (request) => {
  const { q, ...params } = readQuery(
    request,
    z.object({
      sports: sports.optional(),
      from: DATE.optional(),
      to: DATE.optional(),
      q: z.string().max(SEARCH_TEXT_MAX).optional(),
      textAll: z.stringbool().optional(),
      similarTo: z.coerce.number().int().positive().optional(),
      limit: limit.optional(),
    }),
  );
  return Response.json(searchActivities({ ...params, text: q }));
});
