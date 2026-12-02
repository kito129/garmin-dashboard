import { z } from "zod";
import { readQuery, route } from "@/app/api/_lib/http";
import { DISTANCE_BINS_KM, RUN_FILTERS, type DistanceBinKm } from "@/lib/contract/analysis";
import { DATE } from "@/lib/contract/plans";
import { runAnalysis } from "@/lib/queries/analysis";

export const GET = route(async (request) => {
  const params = readQuery(
    request,
    z.object({
      from: DATE.optional(),
      to: DATE,
      run: z.enum(RUN_FILTERS),
      excludeShort: z
        .enum(["true", "false"])
        .default("true")
        .transform((v) => v === "true"),
      binKm: z
        .enum(DISTANCE_BINS_KM.map(String) as [string, ...string[]])
        .default("2")
        .transform((v) => Number(v) as DistanceBinKm),
    }),
  );
  return Response.json(runAnalysis(params));
});
