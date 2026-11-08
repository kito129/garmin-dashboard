import { format, subDays } from "date-fns";
import { z } from "zod";
import { readQuery, route } from "@/app/api/_lib/http";
import { DATE_RE } from "@/lib/dates";
import { healthRange } from "@/lib/queries/health";

const date = z.string().regex(DATE_RE, "must be YYYY-MM-DD").optional();

export const GET = route(async (request) => {
  const params = readQuery(request, z.object({ from: date, to: date, days: z.string().optional() }));
  const to = params.to ?? format(new Date(), "yyyy-MM-dd");
  const days = Math.min(Math.max(Number(params.days) || 90, 1), 1100);
  const from = params.from ?? format(subDays(new Date(`${to}T12:00:00`), days - 1), "yyyy-MM-dd");
  return Response.json(healthRange(from, to));
});
