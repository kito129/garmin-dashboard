import { z } from "zod";
import { readQuery, route } from "@/app/api/_lib/http";
import { RUN_FIELD_KEYS, RUN_FILTERS } from "@/lib/contract/analysis";
import { DATE } from "@/lib/contract/plans";
import { scatterAnalysis } from "@/lib/queries/analysis";

export const GET = route(async (request) => {
  const { y, ...params } = readQuery(
    request,
    z.object({
      from: DATE.optional(),
      to: DATE,
      run: z.enum(RUN_FILTERS),
      excludeShort: z
        .enum(["true", "false"])
        .default("true")
        .transform((v) => v === "true"),
      easyOnly: z
        .enum(["true", "false"])
        .default("false")
        .transform((v) => v === "true"),
      x: z.enum(RUN_FIELD_KEYS),
      y: z
        .string()
        .transform((s) => s.split(","))
        .pipe(z.array(z.enum(RUN_FIELD_KEYS)).min(1).max(2)),
    }),
  );
  return Response.json(scatterAnalysis({ ...params, ys: y }));
});
