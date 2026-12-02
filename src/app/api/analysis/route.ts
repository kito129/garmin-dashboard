import { z } from "zod";
import { readQuery, route } from "@/app/api/_lib/http";
import { RUN_FILTERS } from "@/lib/contract/analysis";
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
    }),
  );
  return Response.json(runAnalysis(params));
});
