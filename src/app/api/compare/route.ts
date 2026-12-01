import { z } from "zod";
import { notFound, readQuery, route } from "@/app/api/_lib/http";
import { parseIds } from "@/lib/metrics/compare";
import { compareView } from "@/lib/queries/compare";

export const GET = route(async (request) => {
  const { ids } = readQuery(
    request,
    z.object({
      ids: z
        .string()
        .optional()
        .transform((v) => parseIds(v)),
    }),
  );
  const view = compareView(ids);
  if (!view) return notFound("Activities");
  return Response.json(view);
});
