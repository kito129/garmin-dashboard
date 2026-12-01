import { z } from "zod";
import { readQuery, route } from "@/app/api/_lib/http";
import { DATE } from "@/lib/contract/plans";
import { PERIODS, VOLUME_METRIC_KEYS } from "@/lib/metrics/load";
import { SPORTS } from "@/lib/metrics/sport";
import { trendsData } from "@/lib/queries/trends";

export const GET = route(async (request) => {
  const params = readQuery(
    request,
    z.object({
      from: DATE.optional(),
      to: DATE,
      sport: z.enum(["all", ...SPORTS]),
      period: z.enum(PERIODS),
      metric: z.enum(VOLUME_METRIC_KEYS),
    }),
  );
  return Response.json(trendsData(params));
});
