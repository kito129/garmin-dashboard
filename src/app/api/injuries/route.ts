import { z } from "zod";
import { readBody, readQuery, route } from "@/app/api/_lib/http";
import { createInjury, injuryOverview } from "@/lib/queries/injuries";
import { injuryInput } from "@/lib/training/injury-schemas";
import { DATE_RE, todayLocal } from "@/lib/dates";

// Injuries with their pain logs and the risk signals. `today` comes from the browser.
export const GET = route(async (request) => {
  const query = readQuery(request, z.object({ today: z.string().regex(DATE_RE, "must be YYYY-MM-DD").optional() }));
  return Response.json(injuryOverview(query.today ?? todayLocal()));
});

export const POST = route(async (request) => {
  const body = await readBody(request, injuryInput);
  if ("response" in body) return body.response;
  return Response.json(createInjury(body.data), { status: 201 });
});
